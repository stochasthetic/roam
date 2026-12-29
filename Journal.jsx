import React, { useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Play,
  Film,
  Car,
  Plane,
  TrainFront,
  Bike,
  Bus,
  Footprints,
  Ship,
  MapPin,
  SlidersHorizontal,
} from "lucide-react";
import { km, date, colors } from "./atlas";
const icons = {
  Flight: Plane,
  Car,
  Taxi: Car,
  Train: TrainFront,
  Metro: TrainFront,
  Motorbike: Bike,
  Cycling: Bike,
  Bus,
  Ferry: Ship,
};
function Route({ trip }) {
  const points = trip.segments.flatMap((s) => s.points);
  let xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]),
    x = Math.min(...xs),
    y = Math.min(...ys),
    w = Math.max(...xs) - x,
    h = Math.max(...ys) - y,
    r = 52 / Math.max(w, h, 0.01);
  const project = ([a, b]) => [
    34 + (a - x - w / 2) * r,
    34 + (b - y - h / 2) * r,
  ];
  return (
    <svg viewBox="0 0 68 68" className="mini" aria-hidden="true">
      {trip.segments.map((s, i) => (
        <polyline
          key={i}
          points={s.points.map(project).join(" ")}
          fill="none"
          stroke={colors[i % colors.length]}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      ))}
      {[points[0], trip.away[0].points[0]].map((p, i) => (
        <circle
          key={i}
          cx={project(p)[0]}
          cy={project(p)[1]}
          r="3.4"
          stroke="white"
          fill={colors[i]}
        />
      ))}
    </svg>
  );
}
export function Journal({
  journeys,
  radius,
  setRadius,
  hours,
  setHours,
  select,
}) {
  const [chosen, pick] = useState(null),
    [year, filter] = useState("All years");
  let t = chosen,
    visible = journeys.filter(
      (j) => year === "All years" || j.a.startsWith(year),
    );
  if (!t)
    return (
      <>
        <div className="line">
          <h2>Trips</h2>
          <select
            value={year}
            aria-label="Trip year"
            onChange={(e) => filter(e.target.value)}
          >
            {[
              "All years",
              ...new Set(journeys.map((t) => t.a.slice(0, 4))),
            ].map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </div>
        <details>
          <summary>
            <SlidersHorizontal /> {visible.length} inferred {visible.length === 1 ? "trip" : "trips"} · {radius} km
            away · {hours}h+
          </summary>
          <p>
            Trips start outside your usual area and end on return. Each needs a
            recorded stop of 30 minutes or more. Your base is estimated from
            frequent visits within 50 days either side. Incomplete journeys and
            stays over 45 days may be missed.
          </p>
          <label>
            From base
            <select value={radius} onChange={(e) => setRadius(+e.target.value)}>
              {[25, 45, 75, 100].map((n) => (
                <option value={n} key={n}>
                  {n} km
                </option>
              ))}
            </select>
          </label>
          <label>
            Minimum time
            <select value={hours} onChange={(e) => setHours(+e.target.value)}>
              {[4, 6, 12, 24, 48].map((n) => (
                <option key={n} value={n}>
                  {n} hours
                </option>
              ))}
            </select>
          </label>
        </details>
        {!visible.length && (
          <p>
            No return trips found. Try a smaller radius or a different year.
          </p>
        )}
        {visible.map((j) => (
          <button
            key={j.a}
            className="trip"
            onClick={(e) => {
              e.currentTarget.closest("article").scrollTop = 0;
              pick(j);
            }}
          >
            <Route trip={j} />
            <span>
              <small>
                {date(j.a)} · {j.days} {j.days === 1 ? "day" : "days"}
              </small>
              <b>
                {j.places
                  .slice(0, 2)
                  .map((p) => p[0])
                  .join(" & ")}
              </b>
              <small>
                {km(j.sum)} km ·{" "}
                {j.modes
                  .slice(0, 2)
                  .map((m) => m[0])
                  .join(" + ")}
              </small>
            </span>
            <ChevronRight />
          </button>
        ))}
      </>
    );
  return (
    <>
      <button className="back" onClick={() => pick(null)}>
        <ArrowLeft />
        All trips
      </button>
      <h2>
        {t.places
          .slice(0, 2)
          .map((p) => p[0])
          .join(" & ")}
      </h2>
      <p>
        {date(t.a)} – {date(t.b)} · {t.days} {t.days === 1 ? "day" : "days"}
      </p>
      <div className="distance">
        {km(t.sum)} <em>km</em>
      </div>
      <div className="actions">
        <button className="mint" onClick={() => select(t, false)}>
          <Play />
          Replay trip
        </button>
        <button onClick={() => select(t, true)}>
          <Film />
          Make video
        </button>
      </div>
      <h3>Transport by distance</h3>
      <div className="bar">
        {t.modes.map(([mode, m], i) => (
          <i
            key={mode}
            style={{
              width: (m / t.sum) * 100 + "%",
              background: colors[i % colors.length],
            }}
          />
        ))}
      </div>
      {t.modes.map(([mode, m], i) => {
        const Icon = icons[mode] || Footprints;
        return (
          <div key={mode} className="mode">
            <Icon color={colors[i % colors.length]} />
            {mode}
            <small>{km(m)} km</small>
            <strong>
              {m / t.sum < 0.001 ? "<0.1" : ((m / t.sum) * 100).toFixed(1)}%
            </strong>
          </div>
        );
      })}
      <h3>Main stops</h3>
      <p>Approximate towns ranked by recorded time, starting from {t.home}.</p>
      {t.places.map(([name, h]) => (
        <div className="mode" key={name}>
          <MapPin />
          {name}
          <small>
            {h < 1 ? Math.round(h * 60) + " min" : Math.round(h) + " hr"}
          </small>
        </div>
      ))}
      <details>
        <summary>{t.segments.length} travel segments</summary>
        {t.segments.map((s) => (
          <p key={s.t}>
            {date(s.t)} · {s.t.slice(11, 16)}
            <br />
            {s.label} · {s.title} · {km(s.m)} km
          </p>
        ))}
      </details>
    </>
  );
}
