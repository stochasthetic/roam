#!/usr/bin/env python3
"""Build MBTiles raster archives ready for `pmtiles convert`.

Uses only the Python 3 standard library.

Examples:
  python3 bake_rasters.py --layer satellite --preset test --output /tmp/sat.mbtiles
  python3 bake_rasters.py --layer terrain --preset south-asia --output terrain.mbtiles
  python3 bake_rasters.py --layer satellite --preset south-asia --max-sat-zoom 9 --output sat.mbtiles
  python3 bake_rasters.py --self-test
"""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import math
import os
import sqlite3
import sys
import tempfile
import time
import urllib.error
import urllib.request

USER_AGENT = "RoamPrivateAtlas/3.0"
COMMIT_BATCH_SIZE = 50
MAX_ATTEMPTS = 3
BASE_BACKOFF_SECONDS = 1.0
MAX_MERCATOR_LAT = 85.05112878

# Bounding boxes as (west, south, east, north) in WGS84 degrees.
SOUTH_ASIA_BBOX = (60.0, 5.0, 99.0, 38.0)
INDIA_CORE_BBOX = (70.0, 14.0, 90.0, 33.0)
DELHI_LON_LAT = (77.2090, 28.6139)

LAYERS = {
    "satellite": {
        "name": "Sentinel-2 Cloudless 2025",
        "description": "EOX Sentinel-2 Cloudless 2025 raster tiles",
        "format": "jpg",
        "magic": b"\xff\xd8",
        # NOTE: EOX WMTS uses {z}/{y}/{x} order (row before column).
        "url_template": (
            "https://tiles.maps.eox.at/wmts/1.0.0/"
            "s2cloudless-2025_3857/default/g/{z}/{y}/{x}.jpg"
        ),
        "attribution": (
            "Sentinel-2 cloudless - https://s2maps.eu by "
            "EOX IT Services GmbH (CC BY-NC-SA 4.0)"
        ),
        "extra_metadata": {},
    },
    "terrain": {
        "name": "AWS Terrarium DEM",
        "description": "AWS Open Data / Mapzen Terrarium elevation PNG tiles",
        "format": "png",
        "magic": b"\x89PNG",
        # NOTE: AWS Terrarium uses standard XYZ {z}/{x}/{y} order.
        "url_template": (
            "https://s3.amazonaws.com/elevation-tiles-prod/"
            "terrarium/{z}/{x}/{y}.png"
        ),
        "attribution": "Elevation tiles by AWS Open Data / Mapzen",
        "extra_metadata": {"encoding": "terrarium"},
    },
}


def xyz_to_tms_y(z: int, y: int) -> int:
    """Convert an XYZ tile row (origin top-left) to MBTiles TMS row (origin bottom-left)."""
    return (1 << z) - 1 - y


def lonlat_to_tile(lon: float, lat: float, z: int) -> tuple[int, int]:
    """Convert WGS84 (lon, lat) to Web Mercator XYZ tile indices (x, y) at zoom z."""
    n = 1 << z
    lon = max(-180.0, min(180.0, lon))
    lat = max(-MAX_MERCATOR_LAT, min(MAX_MERCATOR_LAT, lat))
    x = int(math.floor((lon + 180.0) / 360.0 * n))
    lat_rad = math.radians(lat)
    y = int(
        math.floor(
            (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n
        )
    )
    return max(0, min(n - 1, x)), max(0, min(n - 1, y))


def iter_bbox_tiles(
    z: int, bbox: tuple[float, float, float, float]
) -> list[tuple[int, int, int]]:
    """Return XYZ (z, x, y) tiles covering (west, south, east, north) at zoom z."""
    west, south, east, north = bbox
    x0, y0 = lonlat_to_tile(west, north, z)  # north has smaller XYZ y
    x1, y1 = lonlat_to_tile(east, south, z)  # south has larger XYZ y
    return [
        (z, x, y)
        for x in range(x0, x1 + 1)
        for y in range(y0, y1 + 1)
    ]


def iter_global_tiles(min_z: int, max_z: int) -> list[tuple[int, int, int]]:
    """Return all XYZ (z, x, y) tiles across global zooms [min_z, max_z]."""
    tiles: list[tuple[int, int, int]] = []
    for z in range(min_z, max_z + 1):
        n = 1 << z
        for x in range(n):
            for y in range(n):
                tiles.append((z, x, y))
    return tiles


def build_tile_plan(
    layer: str, preset: str, max_sat_zoom: int = 10
) -> list[tuple[int, int, int]]:
    """Build a deduplicated, zoom-ordered list of XYZ (z, x, y) tiles."""
    if preset == "test":
        tiles = iter_global_tiles(0, 1)
        dx, dy = lonlat_to_tile(DELHI_LON_LAT[0], DELHI_LON_LAT[1], 7)
        tiles.append((7, dx, dy))
        tiles.append((7, min((1 << 7) - 1, dx + 1), dy))
    elif preset == "south-asia":
        tiles = iter_global_tiles(0, 5)
        if layer == "satellite":
            sat_mid_max = min(9, max_sat_zoom)
            for z in range(6, sat_mid_max + 1):
                tiles.extend(iter_bbox_tiles(z, SOUTH_ASIA_BBOX))
            if max_sat_zoom >= 10:
                tiles.extend(iter_bbox_tiles(10, INDIA_CORE_BBOX))
        elif layer == "terrain":
            for z in range(6, 9):
                tiles.extend(iter_bbox_tiles(z, SOUTH_ASIA_BBOX))
        else:
            raise ValueError(f"Unsupported layer: {layer}")
    else:
        raise ValueError(f"Unsupported preset: {preset}")

    # Deduplicate while keeping order.
    seen: set[tuple[int, int, int]] = set()
    unique: list[tuple[int, int, int]] = []
    for tile in tiles:
        if tile not in seen:
            seen.add(tile)
            unique.append(tile)
    return unique


def tile_url(layer: str, z: int, x: int, y: int) -> str:
    """Format the upstream tile URL for the given layer and XYZ coordinates."""
    return LAYERS[layer]["url_template"].format(z=z, x=x, y=y)


def init_mbtiles(
    conn: sqlite3.Connection,
    layer: str,
    min_zoom: int,
    max_zoom: int,
) -> None:
    """Initialize MBTiles 1.3 tables, indexes, and metadata."""
    spec = LAYERS[layer]
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS metadata (
            name TEXT,
            value TEXT
        );
        """
    )
    conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS name ON metadata (name);")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS tiles (
            zoom_level INTEGER NOT NULL,
            tile_column INTEGER NOT NULL,
            tile_row INTEGER NOT NULL,
            tile_data BLOB NOT NULL
        );
        """
    )
    conn.execute(
        """
        CREATE UNIQUE INDEX IF NOT EXISTS tile_index
            ON tiles (zoom_level, tile_column, tile_row);
        """
    )

    metadata = {
        "name": spec["name"],
        "type": "baselayer",
        "version": "1.0.0",
        "description": spec["description"],
        "format": spec["format"],
        "minzoom": str(min_zoom),
        "maxzoom": str(max_zoom),
        "bounds": f"-180,-{MAX_MERCATOR_LAT:.6f},180,{MAX_MERCATOR_LAT:.6f}",
        "attribution": spec["attribution"],
    }
    metadata.update(spec["extra_metadata"])
    conn.executemany(
        "INSERT OR REPLACE INTO metadata (name, value) VALUES (?, ?);",
        list(metadata.items()),
    )
    conn.commit()


def load_existing_tiles(conn: sqlite3.Connection) -> set[tuple[int, int, int]]:
    """Load already stored (zoom_level, tile_column, tile_row) TMS keys."""
    cur = conn.execute("SELECT zoom_level, tile_column, tile_row FROM tiles;")
    return {(row[0], row[1], row[2]) for row in cur.fetchall()}


def finalize_mbtiles(conn: sqlite3.Connection) -> None:
    """Checkpoint WAL and switch back to DELETE journal mode for a single-file archive."""
    conn.commit()
    conn.execute("PRAGMA wal_checkpoint(TRUNCATE);")
    conn.execute("PRAGMA journal_mode=DELETE;")
    conn.commit()


def fetch_tile(
    layer: str,
    z: int,
    x: int,
    y: int,
    timeout: float,
) -> tuple[str, int, int, int, bytes | None, str | None]:
    """Fetch and validate a single tile.

    Returns (status, z, x, y, data, error_message) where status is one of:
    'ok', 'not_found', 'error'.
    """
    spec = LAYERS[layer]
    expected_magic = spec["magic"]
    url = tile_url(layer, z, x, y)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})

    last_error = "unknown error"
    for attempt in range(1, MAX_ATTEMPTS + 1):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                data = resp.read()
            if not data.startswith(expected_magic):
                if layer == "satellite" and data.startswith(b"\x89PNG"):
                    # EOX returns a blank PNG outside Sentinel-2 coverage (far polar ocean).
                    return ("not_found", z, x, y, None, f"no-data PNG: {url}")
                raise ValueError(
                    f"invalid magic bytes {data[:4]!r} (expected {expected_magic!r})"
                )
            return ("ok", z, x, y, data, None)
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                return ("not_found", z, x, y, None, f"HTTP 404: {url}")
            last_error = f"HTTP {exc.code}: {url}"
            retry_after = exc.headers.get("Retry-After") if exc.headers else None
            delay = BASE_BACKOFF_SECONDS * (2 ** (attempt - 1))
            if exc.code == 429 and retry_after:
                try:
                    delay = max(delay, float(retry_after))
                except ValueError:
                    pass
            if exc.code not in (429, 500, 502, 503, 504):
                return ("error", z, x, y, None, last_error)
        except Exception as exc:  # urllib/socket/timeout/validation errors
            last_error = f"{type(exc).__name__}: {exc}"
            delay = BASE_BACKOFF_SECONDS * (2 ** (attempt - 1))

        if attempt < MAX_ATTEMPTS:
            time.sleep(delay)

    return ("error", z, x, y, None, f"{last_error} (after {MAX_ATTEMPTS} attempts)")


def format_bytes(num_bytes: int) -> str:
    value = float(num_bytes)
    for unit in ("B", "KiB", "MiB", "GiB"):
        if value < 1024.0 or unit == "GiB":
            return f"{value:.1f} {unit}" if unit != "B" else f"{int(value)} B"
        value /= 1024.0
    return f"{value:.1f} GiB"


def format_duration(seconds: float) -> str:
    total = max(0, int(round(seconds)))
    hours, rem = divmod(total, 3600)
    minutes, secs = divmod(rem, 60)
    if hours:
        return f"{hours}h{minutes:02d}m{secs:02d}s"
    if minutes:
        return f"{minutes}m{secs:02d}s"
    return f"{secs}s"


def print_progress(
    done: int,
    total: int,
    fetched: int,
    not_found: int,
    failed: int,
    total_bytes: int,
    elapsed: float,
) -> None:
    rate = done / elapsed if elapsed > 0 else 0.0
    eta = (total - done) / rate if rate > 0 else 0.0
    pct = (done / total * 100.0) if total else 100.0
    print(
        f"[{done}/{total} {pct:5.1f}%] "
        f"ok={fetched} 404={not_found} err={failed} "
        f"bytes={format_bytes(total_bytes)} "
        f"elapsed={format_duration(elapsed)} eta={format_duration(eta)}",
        flush=True,
    )


def run_self_test() -> int:
    """Verify TMS conversion, URL ordering, bbox math, and MBTiles schema."""
    # TMS row flipping: y=0 (northmost) <-> (2^z - 1) (southmost).
    assert xyz_to_tms_y(0, 0) == 0
    assert xyz_to_tms_y(1, 0) == 1
    assert xyz_to_tms_y(1, 1) == 0
    assert xyz_to_tms_y(7, 53) == 74
    assert xyz_to_tms_y(7, xyz_to_tms_y(7, 53)) == 53

    # Verify WMTS ({z}/{y}/{x}) vs XYZ ({z}/{x}/{y}) URL order.
    sat_url = tile_url("satellite", 7, 91, 53)
    ter_url = tile_url("terrain", 7, 91, 53)
    assert sat_url.endswith("/7/53/91.jpg"), f"Bad satellite URL order: {sat_url}"
    assert ter_url.endswith("/7/91/53.png"), f"Bad terrain URL order: {ter_url}"

    # Verify Delhi z7 tile coordinates.
    dx, dy = lonlat_to_tile(DELHI_LON_LAT[0], DELHI_LON_LAT[1], 7)
    assert (dx, dy) == (91, 53), f"Unexpected Delhi z7 tile: {(dx, dy)}"

    # Verify presets & --max-sat-zoom cap.
    test_plan = build_tile_plan("satellite", "test")
    assert len(test_plan) == 1 + 4 + 2, f"Expected 7 test tiles, got {len(test_plan)}"
    assert max(t[0] for t in test_plan) == 7

    sa_sat_9 = build_tile_plan("satellite", "south-asia", max_sat_zoom=9)
    sa_sat_10 = build_tile_plan("satellite", "south-asia", max_sat_zoom=10)
    assert max(t[0] for t in sa_sat_9) == 9
    assert max(t[0] for t in sa_sat_10) == 10
    assert len(sa_sat_10) > len(sa_sat_9)

    sa_ter = build_tile_plan("terrain", "south-asia")
    assert max(t[0] for t in sa_ter) == 8

    # Verify MBTiles SQLite round-trip.
    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = os.path.join(tmpdir, "selftest.mbtiles")
        conn = sqlite3.connect(db_path)
        try:
            init_mbtiles(conn, "terrain", 0, 7)
            tms_y = xyz_to_tms_y(7, 53)
            sample = b"\x89PNG\r\n\x1a\n"
            conn.execute(
                "INSERT OR REPLACE INTO tiles "
                "(zoom_level, tile_column, tile_row, tile_data) VALUES (?, ?, ?, ?);",
                (7, 91, tms_y, sample),
            )
            finalize_mbtiles(conn)
            existing = load_existing_tiles(conn)
            assert (7, 91, 74) in existing
            meta = dict(conn.execute("SELECT name, value FROM metadata;").fetchall())
            assert meta["format"] == "png"
            assert meta["encoding"] == "terrarium"
            assert meta["minzoom"] == "0"
            assert meta["maxzoom"] == "7"
        finally:
            conn.close()

    print(
        f"self-test passed "
        f"(test={len(test_plan)}, south-asia sat<=9={len(sa_sat_9)}, "
        f"sat<=10={len(sa_sat_10)}, terrain={len(sa_ter)})"
    )
    return 0


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Fetch raster tiles into an MBTiles archive ready for `pmtiles convert`."
    )
    parser.add_argument(
        "--layer",
        choices=sorted(LAYERS.keys()),
        help="Raster layer to fetch (satellite or terrain).",
    )
    parser.add_argument(
        "--preset",
        choices=("south-asia", "test"),
        default="south-asia",
        help="Tile coverage preset (default: south-asia).",
    )
    parser.add_argument(
        "--output",
        help="Output MBTiles file path (default: <layer>-<preset>.mbtiles).",
    )
    parser.add_argument(
        "--workers",
        type=int,
        default=6,
        help="Concurrent download workers (default: 6).",
    )
    parser.add_argument(
        "--max-sat-zoom",
        type=int,
        default=10,
        help="Maximum zoom for satellite layer (e.g. 9 to skip India core z10; default: 10).",
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=30.0,
        help="Per-request HTTP timeout in seconds (default: 30).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print planned tile counts without downloading.",
    )
    parser.add_argument(
        "--self-test",
        action="store_true",
        help="Run built-in unit tests for TMS math, URL order, and MBTiles schema.",
    )
    args = parser.parse_args(argv)
    if not args.self_test and not args.layer:
        parser.error("--layer is required unless --self-test is passed.")
    if args.workers < 1:
        parser.error("--workers must be >= 1.")
    if args.max_sat_zoom < 6:
        parser.error("--max-sat-zoom must be >= 6.")
    return args


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    if args.self_test:
        return run_self_test()

    layer = args.layer
    preset = args.preset
    output_path = args.output or f"{layer}-{preset}.mbtiles"
    plan = build_tile_plan(layer, preset, max_sat_zoom=args.max_sat_zoom)
    min_zoom = min(t[0] for t in plan)
    max_zoom = max(t[0] for t in plan)

    if args.dry_run:
        by_zoom: dict[int, int] = {}
        for z, _, _ in plan:
            by_zoom[z] = by_zoom.get(z, 0) + 1
        print(f"layer={layer} preset={preset} total={len(plan)} zoom={min_zoom}..{max_zoom}")
        for z in sorted(by_zoom):
            print(f"  z{z}: {by_zoom[z]} tiles")
        return 0

    parent_dir = os.path.dirname(os.path.abspath(output_path))
    if parent_dir:
        os.makedirs(parent_dir, exist_ok=True)

    conn = sqlite3.connect(output_path)
    start = time.monotonic()
    fetched = 0
    not_found = 0
    failed = 0
    skipped = 0
    total_bytes = 0
    pending_writes: list[tuple[int, int, int, bytes]] = []

    try:
        init_mbtiles(conn, layer, min_zoom, max_zoom)
        existing = load_existing_tiles(conn)

        todo: list[tuple[int, int, int]] = []
        for z, x, y in plan:
            tms_y = xyz_to_tms_y(z, y)
            if (z, x, tms_y) in existing:
                skipped += 1
            else:
                todo.append((z, x, y))

        print(
            f"Starting bake: layer={layer} preset={preset} output={output_path} "
            f"planned={len(plan)} skipped={skipped} todo={len(todo)} "
            f"workers={args.workers} zoom={min_zoom}..{max_zoom}",
            flush=True,
        )

        def flush_batch() -> None:
            if not pending_writes:
                return
            conn.executemany(
                "INSERT OR REPLACE INTO tiles "
                "(zoom_level, tile_column, tile_row, tile_data) VALUES (?, ?, ?, ?);",
                pending_writes,
            )
            conn.commit()
            pending_writes.clear()

        completed = 0
        total_todo = len(todo)
        with ThreadPoolExecutor(max_workers=args.workers) as pool:
            futures = [
                pool.submit(fetch_tile, layer, z, x, y, args.timeout)
                for z, x, y in todo
            ]
            for fut in as_completed(futures):
                status, z, x, y, data, err = fut.result()
                completed += 1
                if status == "ok" and data is not None:
                    # Convert XYZ y -> TMS tile_row required by MBTiles.
                    tms_y = xyz_to_tms_y(z, y)
                    pending_writes.append((z, x, tms_y, data))
                    fetched += 1
                    total_bytes += len(data)
                elif status == "not_found":
                    not_found += 1
                    print(f"404 z={z} x={x} y={y}: {err}", flush=True)
                else:
                    failed += 1
                    print(f"ERR z={z} x={x} y={y}: {err}", file=sys.stderr, flush=True)

                if len(pending_writes) >= COMMIT_BATCH_SIZE:
                    flush_batch()
                    print_progress(
                        completed,
                        total_todo,
                        fetched,
                        not_found,
                        failed,
                        total_bytes,
                        time.monotonic() - start,
                    )
                elif completed == total_todo or completed % COMMIT_BATCH_SIZE == 0:
                    print_progress(
                        completed,
                        total_todo,
                        fetched,
                        not_found,
                        failed,
                        total_bytes,
                        time.monotonic() - start,
                    )

        flush_batch()
        finalize_mbtiles(conn)
        stored_total = conn.execute("SELECT COUNT(*) FROM tiles;").fetchone()[0]
    finally:
        conn.close()

    elapsed = time.monotonic() - start
    file_size = os.path.getsize(output_path) if os.path.exists(output_path) else 0
    print(
        f"Done: total_in_db={stored_total} fetched={fetched} skipped={skipped} "
        f"404={not_found} failures={failed} payload={format_bytes(total_bytes)} "
        f"elapsed={format_duration(elapsed)} file_size={format_bytes(file_size)} "
        f"({file_size} bytes)",
        flush=True,
    )
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
