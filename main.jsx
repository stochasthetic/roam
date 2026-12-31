import { extent, region, localDetail, downloadRegion } from "./satellite.js";
import { TimelineGuide } from "./TimelineGuide";
import "./fonts.css";
import { Journal } from "./Journal";
import { discover, modeName } from "./trips";
import {
  Map as MapIcon,
  BookOpen,
  SwatchBook,
  Film,
  SlidersHorizontal,
  Ellipsis,
  Layers,
  Sun,
  Moon,
  Upload,
  Download,
  Maximize,
  Plus,
  Minus,
  Play,
  Pause,
  X,
} from "lucide-react";
import React, { useState as state, useMemo, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  imagery,
  mapUrl,
  loadFilmCities,
  month,
  counter,
  atlas,
  prepare,
  timeline,
  current,
  renderer,
  km,
  date,
} from "./atlas";
import {
  mountRoamMap,
  probeArchives,
  buildBoundariesGeoJSON,
} from "./map-engine";
import { record } from "./video";
import "./style.css";

let promptInstall;
window.addEventListener("beforeinstallprompt", (ev) => {
  ev.preventDefault();
  promptInstall = ev;
  window.dispatchEvent(new Event("readyinstall"));
});

const fit = { x: 0, y: 0, z: 1 },
  defaultFilters = {
    year: "All years",
    mode: "All modes",
    min: 0,
    start: "",
    end: "",
  };
const time = (s) => "0:" + String(Math.floor(s)).padStart(2, "0");
const web = import.meta.env.MODE === "browser";
const demoMode = web && location.hash === "#demo";
function switchAtlas(demo) {
  history.replaceState(null, "", demo ? "#demo" : location.pathname);
  location.reload();
}
const fetchRows = async () => {
  if (web) {
    const { localAtlas, fictionalRows } = await import("./browser-atlas.js");
    const rows = await (demoMode ? fictionalRows() : localAtlas("load"));
    return rows.map((x) =>
      x.kind === "Trip" ? { ...x, title: modeName(x.title) } : x,
    );
  }
  let r = await fetch("./events");
  if (!r.ok) throw Error();
  return (await r.json()).map((x) =>
    x.kind === "Trip" ? { ...x, title: modeName(x.title) } : x,
  );
};

function App({ map, initial, availability }) {
  const useGL = !!(availability.world || availability.india);
  const [rows, setRows] = state(initial),
    [filters, set] = state(defaultFilters),
    [trace, setTrace] = state(false),
    [duration, length] = state(24),
    [speed, rate] = state(1);
  const [panel, open] = state(
      location.hash === "#install"
        ? "Install Roam"
        : location.hash === "#import"
          ? "Import"
          : "",
    ),
    [view, move] = state(fit),
    [progress, seek] = state(0),
    [playing, play] = state(false),
    [size, resize] = state(0);
  const [busy, status] = state(""),
    [msg, say] = state(""),
    [query, search] = state(""),
    [kind, type] = state("All records"),
    [single, focus] = state(null);
  const [radius, setRadius] = state(+localStorage.radius || 45),
    [hours, setHours] = state(+localStorage.hours || 6),
    [format, setFormat] = state("Portrait"),
    [quality, setQuality] = state(localStorage.videoQuality || "1080p"),
    [labels, showLabels] = state(true),
    [canInstall, ready] = state(!!promptInstall);
  const [style, setStyle] = state(localStorage.mapStyle || "Atlas"),
    [layer, setLayer] = state(null);
  const [dark, setDark] = state(localStorage.theme === "dark"),
    [camera, setCamera] = state(localStorage.roamCamera || "Follow"),
    [motion, setMotion] = state(localStorage.motion || "Arrow");

  const glContainer = useRef(null);
  const glRef = useRef(null);
  const canvas = useRef(null);
  const draw = useRef(null);
  const drag = useRef(null);
  const progressRef = useRef(0);
  const userPannedRef = useRef(false);
  const distRef = useRef(null);
  const monthRef = useRef(null);
  const timeRef = useRef(null);
  const rangeRef = useRef(null);
  const abortVideoRef = useRef(null);

  useEffect(() => {
    localStorage.radius = radius;
    localStorage.hours = hours;
  }, [radius, hours]);
  useEffect(() => {
    localStorage.videoQuality = quality;
  }, [quality]);
  useEffect(() => {
    let f = () => ready(!!promptInstall);
    window.addEventListener("readyinstall", f);
    return () => window.removeEventListener("readyinstall", f);
  }, []);

  const journeys = useMemo(
    () => discover(rows, radius, hours),
    [rows, radius, hours],
  );
  useEffect(() => {
    if (panel) {
      play(false);
      document.querySelector("article .close")?.focus({ preventScroll: true });
    }
  }, [panel]);

  const chosen = single?.segments;
  const trips = useMemo(() => rows.filter((r) => r.kind === "Trip"), [rows]);
  const track = useMemo(
    () =>
      timeline(
        single && !chosen
          ? [single]
          : (chosen || trips).filter(
              (r) =>
                (filters.year === "All years" ||
                  r.t.startsWith(filters.year)) &&
                (filters.mode === "All modes" || filters.mode === r.title) &&
                r.m >= filters.min * 1000 &&
                (!filters.start || r.t >= filters.start) &&
                (!filters.end || r.t.slice(0, 10) <= filters.end),
            ),
        chosen ? [] : journeys,
      ),
    [filters, trips, single, journeys],
  );
  const trackRef = useRef(track);
  trackRef.current = track;
  const { e, m } = current(track, progress),
    n = track.legs.length;

  // Raster fallback loading only when MapLibre/PMTiles archive isn't available for the chosen style.
  const needsLegacyRaster =
    !useGL ||
    (style === "Satellite" && !availability.satellite) ||
    (style === "Terrain" && !availability.terrain);
  const loading = !useGL && style !== "Atlas" && layer?.style !== style;
  const box = useMemo(() => extent(track.legs), [track]);
  const area = useMemo(() => region(box), [box]);
  const [detailState, setDetail] = state(null);
  const [onlineRequest, requestOnline] = state(null);
  const enhanced = web && !useGL && style === "Satellite" && n > 0;
  const detail =
    enhanced && detailState?.box === box ? detailState.image : null;
  const pendingDetail =
    enhanced && (detailState?.box !== box || detailState.pending);
  useEffect(() => {
    if (!enhanced) {
      setDetail(null);
      requestOnline(null);
      return;
    }
    const abort = new AbortController();
    const online = onlineRequest === box && area;
    setDetail((old) => ({
      box,
      pending: true,
      image: old?.box === box ? old.image : null,
    }));
    const job = online
      ? downloadRegion(
          area,
          AbortSignal.any([abort.signal, AbortSignal.timeout(30000)]),
        )
      : localDetail(box, mapUrl, abort.signal);
    job
      .then((image) => {
        if (!abort.signal.aborted) setDetail({ box, image, pending: false });
      })
      .catch(() => {
        if (!abort.signal.aborted)
          setDetail((old) => ({
            box,
            image: old?.image,
            pending: false,
            error: true,
          }));
      });
    return () => abort.abort();
  }, [enhanced, box, area, onlineRequest]);

  const appearance = useMemo(
    () => ({
      style: loading ? "Atlas" : style,
      dark,
      motion,
      camera,
      duration,
      detail,
      raster:
        useGL || loading || style === "Atlas" ? null : layer?.images || null,
    }),
    [style, dark, motion, camera, duration, layer, loading, useGL, detail],
  );

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.theme = dark ? "dark" : "light";
    localStorage.motion = motion;
    localStorage.roamCamera = camera;
  }, [dark, motion, camera]);

  useEffect(() => {
    localStorage.mapStyle = style;
    if (useGL || style === "Atlas") {
      if (style === "Atlas") setLayer(null);
      return;
    }
    let live = true;
    imagery(style)
      .then((images) => {
        if (live) setLayer({ style, images });
      })
      .catch(() => {
        if (live) {
          setStyle("Atlas");
          say("Couldn’t load the map. Check your connection and try again.");
        }
      });
    return () => {
      live = false;
    };
  }, [style, useGL]);

  function updateHudDom(p) {
    const cur = current(trackRef.current, p);
    if (cur.e) {
      if (distRef.current) distRef.current.textContent = counter(cur.m) + " ";
      if (monthRef.current) monthRef.current.textContent = month(cur.e.t);
    }
    if (timeRef.current) timeRef.current.textContent = time(p * duration);
    if (rangeRef.current) {
      rangeRef.current.value = String(p);
      rangeRef.current.style.setProperty("--pct", p * 100 + "%");
    }
  }

  function applyProgress(p, follow = true) {
    const clamped = Math.max(0, Math.min(1, p));
    progressRef.current = clamped;
    if (glRef.current) {
      glRef.current.applyFrame(clamped, follow && !userPannedRef.current);
    } else {
      draw.current?.(clamped);
    }
    updateHudDom(clamped);
  }

  function setProgressAndSync(p) {
    applyProgress(p, true);
    seek(progressRef.current);
  }

  function change(f = {}, one = chosen ? single : null) {
    userPannedRef.current = false;
    set({ ...filters, ...f });
    focus(one);
    play(false);
    progressRef.current = 0;
    seek(0);
    move(fit);
  }

  // Mount MapLibre GL instance once if PMTiles archives are present.
  useEffect(() => {
    if (!useGL || !glContainer.current) return;
    const ctrl = mountRoamMap(glContainer.current, {
      mapData: map,
      availability,
      style,
      dark,
      labels,
      motion,
      onUserInteract: () => {
        userPannedRef.current = true;
      },
    });
    glRef.current = ctrl;
    return () => {
      ctrl.destroy();
      glRef.current = null;
    };
  }, [useGL]);

  // Update MapLibre style/appearance when user toggles controls.
  useEffect(() => {
    if (!glRef.current) return;
    glRef.current.setAppearance({
      style,
      dark,
      labels,
      motion,
      availability,
    });
  }, [style, dark, labels, motion, useGL]);

  // Update MapLibre track geometry & camera plan when data/filters/camera/duration change.
  useEffect(() => {
    if (!glRef.current) return;
    userPannedRef.current = false;
    glRef.current.setTrack(track, {
      trace,
      cameraMode: camera,
      duration,
    });
    glRef.current.applyFrame(progressRef.current, true);
    updateHudDom(progressRef.current);
  }, [track, trace, camera, duration, size, useGL]);

  // Fallback 2D Canvas setup (only used if PMTiles archives aren't available).
  useEffect(() => {
    const target = useGL ? glContainer.current : canvas.current;
    if (!target) return;
    const obs = new ResizeObserver(() => resize((i) => i + 1));
    obs.observe(target);
    return () => obs.disconnect();
  }, [useGL]);

  useEffect(() => {
    if (useGL || !canvas.current) return;
    let el = canvas.current,
      r = Math.min(2, devicePixelRatio);
    el.width = el.clientWidth * r;
    el.height = el.clientHeight * r;
    draw.current = n
      ? renderer(el, map, track, view, trace, false, labels, appearance)
      : null;
    draw.current?.(progressRef.current);
  }, [useGL, size, track, trace, view, labels, appearance, n]);

  useEffect(() => {
    if (!playing) updateHudDom(progressRef.current);
  }, [progress, duration, track, playing]);

  // Decoupled rAF playback loop: zero 60 Hz React re-renders!
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let id;
    let lastSync = last;
    function step(now) {
      let dt = Math.max(0, now - last);
      last = now;
      const next = Math.min(
        1,
        progressRef.current + (dt * speed) / 1000 / duration,
      );
      applyProgress(next, true);
      if (next >= 1) {
        seek(1);
        play(false);
        return;
      }
      if (now - lastSync > 250) {
        lastSync = now;
        seek(next);
      }
      id = requestAnimationFrame(step);
    }
    id = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(id);
      seek(progressRef.current);
    };
  }, [playing, duration, speed]);

  useEffect(() => {
    function esc(ev) {
      if (ev.key === "Escape") open("");
    }
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  useEffect(() => {
    if (msg) {
      let id = setTimeout(() => say(""), 6500);
      return () => clearTimeout(id);
    }
  }, [msg]);

  async function upload(files) {
    if (!files.length) return;
    status("Importing…");
    let added = 0,
      updated = 0,
      failed = 0;
    for (let file of files) {
      try {
        let data;
        if (web) {
          const { localAtlas } = await import("./browser-atlas.js");
          data = await localAtlas("import", file);
        } else {
          let res = await fetch("./import", {
            method: "POST",
            body: file,
            headers: { "X-File": file.name.replace(/[^ -~]/g, "_") },
          });
          data = await res.json();
        }
        added += data.added;
        updated += data.updated;
      } catch {
        failed++;
      }
    }
    try {
      setRows(prepare(await fetchRows(), map));
      change(defaultFilters, null);
      say(
        added +
          " added · " +
          updated +
          " updated" +
          (failed
            ? " · " + failed + " failed"
            : !added && !updated
              ? " · No new supported records"
              : ""),
      );
    } finally {
      status("");
      open("");
    }
  }

  async function save() {
    open("");
    const controller = new AbortController();
    abortVideoRef.current = controller;
    status("Preparing 0%");
    try {
      await loadFilmCities(map).catch(() => {});
      const info = await record(
        map,
        track,
        trace,
        duration,
        (p) => status("Rendering " + p + "%"),
        format,
        labels,
        appearance,
        { quality, signal: controller.signal },
      );
      say(
        `Video ready (${info.width}×${info.height} · ${(info.bytes / 1024 / 1024).toFixed(1)} MB)`,
      );
    } catch (err) {
      if (err?.name === "AbortError") {
        say("Video export cancelled");
      } else {
        say(
          "Video encoding failed. Try a recent Chromium browser with WebCodecs.",
        );
      }
    } finally {
      abortVideoRef.current = null;
      status("");
    }
  }

  function zoom(z) {
    if (glRef.current) {
      userPannedRef.current = true;
      glRef.current.zoomBy(z);
    } else {
      move({ ...view, z: Math.max(0.4, Math.min(500, view.z * z)) });
    }
  }

  function resetFit() {
    userPannedRef.current = false;
    if (glRef.current) glRef.current.fitTrack();
    else move(fit);
  }

  const mapOptions = (
    <>
      <label>
        Map style
        <select value={style} onChange={(ev) => setStyle(ev.target.value)}>
          {["Atlas", "Satellite", "Terrain"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      {loading && <small role="status">Loading {style.toLowerCase()}…</small>}
      {enhanced && !loading && (
        <div className="satellite-info">
          <p role="status">
            {pendingDetail
              ? onlineRequest === box
                ? "Loading NASA region…"
                : "Loading the offline satellite pack (24 MiB on first use)…"
              : detailState?.error
                ? "Extra detail unavailable. Using the last available map."
                : detail?.url
                  ? "NASA region ready for preview and export."
                  : "Offline satellite pack ready for preview and export."}
          </p>
          {area && onlineRequest !== box && (
            <>
              <p>
                Optional regional detail sends a broad map area and your IP
                address to NASA GIBS. Your file and individual stops stay here.
                Applies to this selection only.
              </p>
              <button
                disabled={pendingDetail}
                onClick={() => requestOnline(box)}
              >
                Load NASA region
              </button>
            </>
          )}
          {(!area || detail?.url) && (
            <p>
              Blue Marble is an overview map. For sharper close-ups, use Atlas
              or select Fixed overview.
            </p>
          )}
          {onlineRequest === box && (
            <button onClick={() => requestOnline(null)}>
              Use offline pack
            </button>
          )}
        </div>
      )}
      {needsLegacyRaster && useGL && style !== "Atlas" && (
        <small role="status">
          {style} archive unavailable on server — showing Atlas vector map.
        </small>
      )}
      <label>
        Animation
        <select value={motion} onChange={(ev) => setMotion(ev.target.value)}>
          <option>Arrow</option>
          <option>Line</option>
        </select>
      </label>
      <label>
        Camera
        <select
          value={camera}
          onChange={(ev) => {
            setCamera(ev.target.value);
            userPannedRef.current = false;
            move(fit);
          }}
        >
          <option value="Follow">Auto zoom</option>
          <option value="Close">Auto zoom · closer</option>
          <option value="Fixed">Fixed overview</option>
        </select>
      </label>
      <label>
        Dark mode
        <input
          type="checkbox"
          checked={dark}
          onChange={(ev) => setDark(ev.target.checked)}
        />
      </label>
      <label>
        Place names
        <input
          type="checkbox"
          checked={labels}
          onChange={(ev) => showLabels(ev.target.checked)}
        />
      </label>
    </>
  );

  const list =
    panel === "Library"
      ? rows
          .filter(
            (r) =>
              (kind === "All records" || r.kind === kind) &&
              [r.title, r.label, r.route, r.t.slice(0, 10), r.kind]
                .join(" ")
                .toLowerCase()
                .includes(query.toLowerCase()),
          )
          .reverse()
      : [];

  return (
    <>
      <header inert={!!panel}>
        <strong>
          <img src="./icon.svg" alt="" width="34" />
          {availability.demo ? "Roam · Demo" : "Roam"}
        </strong>
        <button aria-label="Import" onClick={() => open("Import")}>
          <Upload />
          <span>Import</span>
        </button>
        {abortVideoRef.current && (
          <button
            className="cancel-video"
            onClick={() => abortVideoRef.current?.abort()}
          >
            Cancel
          </button>
        )}
        <button
          className="mint"
          disabled={!!busy}
          onClick={() => open("Make video")}
        >
          <Film />
          {busy || "Make video"}
        </button>
      </header>
      <div className="tabs" inert={!!panel}>
        {[
          ["Atlas", MapIcon],
          ["Trips", BookOpen],
          ["Library", SwatchBook],
          ["More", Ellipsis],
        ].map(([name, Icon]) => (
          <button
            key={name}
            aria-current={panel === name || (!panel && name === "Atlas")}
            onClick={() => {
              play(false);
              open(name === "Atlas" ? "" : name);
            }}
          >
            <Icon />
            {name}
          </button>
        ))}
      </div>
      <main inert={!!panel}>
        {useGL ? (
          <div ref={glContainer} className="map-host" />
        ) : (
          <canvas
            ref={canvas}
            onPointerDown={(ev) => {
              ev.target.setPointerCapture(ev.pointerId);
              drag.current = [ev.clientX, ev.clientY, view];
            }}
            onLostPointerCapture={() => (drag.current = null)}
            onPointerMove={(ev) => {
              if (drag.current) {
                let [x, y, v] = drag.current;
                move({
                  ...v,
                  x: v.x + (ev.clientX - x) / ev.target.clientWidth,
                  y: v.y + (ev.clientY - y) / ev.target.clientHeight,
                });
              }
            }}
          />
        )}
        {e ? (
          <section>
            <div className="distance">
              <span ref={distRef}>{counter(m)} </span>
              <em>km</em>
            </div>
            <div className="caption" ref={monthRef}>
              {month(e.t)}
            </div>
            {single && (
              <button
                className="clear"
                onClick={() => change(defaultFilters, null)}
              >
                <X /> Clear selection
              </button>
            )}
          </section>
        ) : (
          <section className={web ? "web-start" : ""}>
            <h2>
              {trips.length ? "No matching trips" : "Import your Timeline"}
            </h2>
            <button
              onClick={() =>
                trips.length ? change(defaultFilters) : open("Import")
              }
            >
              {trips.length ? "Reset filters" : "Import JSON"}
            </button>
            {web && !rows.length && (
              <button className="mint" onClick={() => switchAtlas(true)}>
                Try sample trip
              </button>
            )}
          </section>
        )}
        <aside>
          <select
            aria-label="Year"
            value={filters.year}
            onChange={(ev) =>
              change({ year: ev.target.value, start: "", end: "" }, null)
            }
          >
            <option>All years</option>
            {[...new Set(trips.map((r) => r.t.slice(0, 4)))]
              .reverse()
              .map((y) => (
                <option key={y}>{y}</option>
              ))}
          </select>
          <button aria-label="Settings" onClick={() => open("Replay settings")}>
            <SlidersHorizontal />
          </button>
        </aside>
        <nav>
          <button
            aria-label="Map layers"
            title="Map layers"
            onClick={() => open("Map layers")}
          >
            <Layers />
          </button>
          <button
            aria-label={dark ? "Light mode" : "Dark mode"}
            title={dark ? "Light mode" : "Dark mode"}
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          <button aria-label="Zoom in" onClick={() => zoom(1.5)}>
            <Plus />
          </button>
          <button aria-label="Zoom out" onClick={() => zoom(1 / 1.5)}>
            <Minus />
          </button>
          <button aria-label="Fit map" onClick={resetFit}>
            <Maximize />
          </button>
        </nav>
        <footer>
          <button
            disabled={!e}
            className="mint"
            aria-label={playing ? "Pause" : "Play"}
            onClick={() => {
              userPannedRef.current = false;
              if (progressRef.current >= 1) setProgressAndSync(0);
              play(!playing);
            }}
          >
            {playing ? (
              <Pause fill="currentColor" />
            ) : (
              <Play fill="currentColor" />
            )}
          </button>
          <span ref={timeRef}>{time(progress * duration)}</span>
          <input
            ref={rangeRef}
            aria-label="Replay position"
            type="range"
            min="0"
            max="1"
            step=".0001"
            defaultValue={progress}
            disabled={!n}
            onChange={(ev) => {
              userPannedRef.current = false;
              setProgressAndSync(+ev.target.value);
            }}
            style={{ "--pct": progress * 100 + "%" }}
          />
          <span>{time(duration)}</span>
          <select
            aria-label="Playback speed"
            value={speed}
            onChange={(ev) => rate(+ev.target.value)}
          >
            {[0.25, 0.5, 1, 2].map((x) => (
              <option key={x} value={x}>
                {x}×
              </option>
            ))}
          </select>
        </footer>
        <address>
          {trace
            ? "GPS samples · dashed links lack samples"
            : "Schematic routes"}{" "}
          · IST · OSM/Protomaps · Survey of India ·{" "}
          <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">
            GeoNames
          </a>{" "}
          CC BY 4.0{style === "Satellite" && " · NASA Blue Marble / GIBS"}
        </address>
        {(msg || loading) && (
          <output>{msg || "Loading " + style.toLowerCase() + "…"}</output>
        )}
      </main>
      {panel && (
        <div className="shade" onClick={() => open("")}>
          <article
            key={panel}
            role="dialog"
            aria-label={panel}
            onClick={(ev) => ev.stopPropagation()}
          >
            <button
              className="close"
              aria-label="Close"
              onClick={() => open("")}
            >
              <X />
            </button>
            {panel !== "Trips" && <h2>{panel}</h2>}
            {panel === "Map layers" ? (
              <>
                {mapOptions}
                <p>
                  Auto zoom follows your route and pulls back at the end.
                  {web
                    ? "Satellite downloads the same offline pack for every trip. Regional detail is optional."
                    : "Built-in maps use local images. Optional tile archives add detail."}
                </p>
                <button className="mint" onClick={() => open("")}>
                  Done
                </button>
              </>
            ) : panel === "Trips" ? (
              <Journal
                {...{ journeys, radius, setRadius, hours, setHours }}
                select={(j, video) => {
                  change(defaultFilters, j);
                  open(video ? "Make video" : "");
                  if (!video) {
                    setProgressAndSync(0);
                    play(true);
                  }
                }}
              />
            ) : panel === "More" ? (
              <>
                {[
                  "Map layers",
                  "Import",
                  "Install Roam",
                  "Replay settings",
                ].map((x) => (
                  <button className="row" key={x} onClick={() => open(x)}>
                    {x}
                  </button>
                ))}
                {web && (
                  <>
                    <a className="row" href="https://stochasthetic.com/roam/">
                      About Roam ↗
                    </a>
                    <button
                      className="row"
                      onClick={() => switchAtlas(!demoMode)}
                    >
                      {demoMode ? "Exit demo" : "Try sample trip"}
                    </button>
                    {!demoMode && rows.length > 0 && (
                      <button
                        className="row"
                        disabled={!!busy}
                        onClick={async () => {
                          if (
                            !confirm(
                              "Delete all imported Roam records in this browser? Keep your original export. This cannot be undone.",
                            )
                          )
                            return;
                          try {
                            const { localAtlas } =
                              await import("./browser-atlas.js");
                            await localAtlas("clear");
                            location.reload();
                          } catch {
                            say("Could not clear this atlas.");
                          }
                        }}
                      >
                        Clear local atlas
                      </button>
                    )}
                  </>
                )}
                <p>
                  Private atlas · Roam{" "}
                  {
                    document.querySelector("script[data-app=roam]")?.dataset
                      .version
                  }
                  <br />
                  Google Timeline distances · IST
                  <br />
                  OpenStreetMap · Protomaps · Survey of India · Natural Earth ·
                  EOX Sentinel-2 Cloudless 2025 · AWS Terrarium · GeoNames CC BY
                  4.0
                </p>
              </>
            ) : panel === "Install Roam" ? (
              <>
                {matchMedia("(display-mode: standalone)").matches ? (
                  <p>Roam is installed on this device.</p>
                ) : canInstall ? (
                  <button
                    className="mint"
                    onClick={async () => {
                      await promptInstall.prompt();
                      promptInstall = null;
                      ready(false);
                    }}
                  >
                    Install Roam
                  </button>
                ) : (
                  <p>
                    In Chrome, open the ⋮ menu and choose Add to Home screen →
                    Install. On iPhone, open Safari and choose Share → Add to
                    Home Screen.
                  </p>
                )}
                <p>
                  {web
                    ? "Keep your original export. Browser storage is specific to this device and can be cleared."
                    : "Keep the local server running on this device."}
                </p>
              </>
            ) : panel === "Replay settings" || panel === "Make video" ? (
              <>
                <p>
                  {n
                    ? km(track.sum) + " km · " + n + " segments"
                    : "No matching journeys. Adjust the period or filters."}
                </p>
                <label>
                  Period
                  <select
                    value={chosen ? single.a : single ? "record" : filters.year}
                    onChange={(ev) => {
                      let j = journeys.find((x) => x.a === ev.target.value);
                      change(
                        {
                          ...defaultFilters,
                          year: j ? "All years" : ev.target.value,
                        },
                        j || null,
                      );
                    }}
                  >
                    {single && !chosen && (
                      <option value="record">Selected record</option>
                    )}
                    <option>All years</option>
                    {[...new Set(trips.map((r) => r.t.slice(0, 4)))]
                      .reverse()
                      .map((y) => (
                        <option key={y}>{y}</option>
                      ))}
                    <optgroup label="Trips">
                      {journeys.map((j) => (
                        <option key={j.a} value={j.a}>
                          {j.places[0][0]} · {j.a.slice(0, 7)}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </label>
                {["start", "end"].map((k) => (
                  <label key={k}>
                    {k === "start" ? "From" : "Through"}
                    <input
                      type="date"
                      value={filters[k]}
                      onChange={(ev) =>
                        change(
                          { [k]: ev.target.value, year: "All years" },
                          single?.kind ? null : single,
                        )
                      }
                    />
                  </label>
                ))}
                <label>
                  Duration · {duration}s
                  <input
                    aria-label="Duration"
                    type="range"
                    min="5"
                    max="59"
                    value={duration}
                    onChange={(ev) => length(+ev.target.value)}
                  />
                </label>
                <label>
                  Frame
                  <select
                    value={format}
                    onChange={(ev) => setFormat(ev.target.value)}
                  >
                    {["Portrait", "Landscape", "Square"].map((x, i) => (
                      <option key={x} value={x}>
                        {x} · {["9:16", "16:9", "1:1"][i]}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Quality
                  <select
                    value={quality}
                    onChange={(ev) => setQuality(ev.target.value)}
                  >
                    <option value="1080p">1080p HD</option>
                    <option value="720p">720p Fast</option>
                  </select>
                </label>
                {mapOptions}
                <label>
                  Travel mode
                  <select
                    value={filters.mode}
                    onChange={(ev) => change({ mode: ev.target.value })}
                  >
                    <option>All modes</option>
                    {[...new Set(trips.map((e) => e.title))].sort().map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Minimum distance
                  <select
                    value={filters.min}
                    onChange={(ev) => change({ min: +ev.target.value })}
                  >
                    {[0, 1, 10, 50, 100, 500].map((x) => (
                      <option key={x} value={x}>
                        {x} km
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Route style
                  <select
                    value={+trace}
                    onChange={(ev) => setTrace(!!+ev.target.value)}
                  >
                    <option value="0">Overview arcs</option>
                    <option value="1">GPS samples</option>
                  </select>
                </label>
                <p>
                  Preview speed doesn't affect export. Routes fit the frame
                  automatically. Shared videos can reveal locations.
                </p>
                <div className="actions">
                  <button
                    onClick={() => {
                      change(defaultFilters, null);
                      setTrace(false);
                      length(24);
                      setFormat("Portrait");
                      setQuality("1080p");
                      setMotion("Arrow");
                      setCamera("Follow");
                      setStyle("Atlas");
                      showLabels(true);
                      rate(1);
                    }}
                  >
                    Reset
                  </button>
                  <button
                    onClick={() => {
                      open("");
                      setProgressAndSync(0);
                      play(true);
                    }}
                    disabled={!n || loading}
                  >
                    Preview
                  </button>
                  {panel === "Make video" && (
                    <button
                      className="mint"
                      disabled={
                        !n ||
                        e?.kind !== "Trip" ||
                        !!busy ||
                        loading ||
                        pendingDetail
                      }
                      onClick={save}
                    >
                      <Download />
                      Save video
                    </button>
                  )}
                </div>
              </>
            ) : panel === "Import" && availability.demo ? (
              web ? (
                <>
                  <p>This fictional trip is separate from your data.</p>
                  <button className="mint" onClick={() => switchAtlas(false)}>
                    Exit demo
                  </button>
                </>
              ) : (
                <p>
                  Read-only demo. Stop it and run pnpm start to import your own
                  Timeline.
                </p>
              )
            ) : panel === "Import" ? (
              <>
                <TimelineGuide />
                <h3>Choose your file</h3>
                <p>
                  {web ? (
                    "JSON and Takeout ZIP files are processed and saved in this browser only. Up to 128 MiB per file and extracted JSON. Reimports update matches. Keep your original export. Clear records under More."
                  ) : (
                    <>
                      Select Timeline JSON or Maps Takeout ZIPs. Existing
                      matches are skipped or updated on your private server.
                      Photos, reviews and saved places stay separate from trips.
                    </>
                  )}
                </p>
                <input
                  aria-label="Timeline JSON or Takeout ZIP"
                  type="file"
                  multiple
                  accept=".zip,.json"
                  disabled={!!busy}
                  onChange={(ev) => upload(ev.target.files)}
                />
                <p>{busy || "Only files you select are read."}</p>
              </>
            ) : (
              <>
                <input
                  placeholder="Search city, place, mode or YYYY-MM-DD"
                  value={query}
                  onChange={(ev) => search(ev.target.value)}
                />
                <label>
                  {list.length} results
                  <select value={kind} onChange={(ev) => type(ev.target.value)}>
                    {[
                      "All records",
                      "Trip",
                      "Visit",
                      "Photo",
                      "Review",
                      "Saved",
                      "Label",
                    ].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
                <p>
                  Nearest towns are approximate. Review and upload dates may
                  differ from visit dates. Showing up to 200 newest matches.
                </p>
                {list.slice(0, 200).map((r, i) => (
                  <button
                    className="row"
                    key={i}
                    onClick={() => {
                      change({}, r);
                      open("");
                    }}
                  >
                    {r.title} · {r.label}
                    <small>
                      {r.kind === "Trip" ? "Segment" : r.kind} ·{" "}
                      {r.t ? date(r.t) + " " + r.t.slice(11, 16) : "Undated"}
                      {r.end ? " – " + r.end.slice(11, 16) : ""}
                      {r.m ? " · " + km(r.m) + " km" : ""}
                    </small>
                  </button>
                ))}
              </>
            )}
          </article>
        </div>
      )}
    </>
  );
}

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  const sw = navigator.serviceWorker;
  const previous = sw.controller;
  sw.addEventListener(
    "controllerchange",
    () => {
      if (!previous || sw.controller === previous) return;
      const refresh = () => {
        if (
          document.querySelector(
            "header button.mint:disabled, article input[type=file]:disabled",
          )
        ) {
          setTimeout(refresh, 1000);
        } else location.reload();
      };
      refresh();
    },
    { once: true },
  );
  sw.register("./sw.js", { updateViaCache: "none" })
    .then((reg) => {
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) reg.update().catch(() => {});
      });
    })
    .catch(() => {});
}

Promise.all([atlas(), fetchRows(), web ? { demo: demoMode } : probeArchives()])
  .then(([map, rows, availability]) => {
    const boundaries = buildBoundariesGeoJSON(map.worldTopo, map.statesCoords);
    map.countriesGeoJSON = boundaries.countriesGeoJSON;
    map.statesGeoJSON = boundaries.statesGeoJSON;
    createRoot(document.querySelector("#root")).render(
      <App
        map={map}
        initial={prepare(rows, map)}
        availability={availability}
      />,
    );
  })
  .catch(() =>
    createRoot(document.querySelector("#root")).render(
      <article>
        <h2>Reconnect to Roam</h2>
        <p>
          {web
            ? "Check your connection and allow site storage, then reload."
            : "Check that the local Roam server is running, then reload."}
        </p>
        <button className="mint" onClick={() => location.reload()}>
          Try again
        </button>
      </article>,
    ),
  );
