import gzip
import datetime as dt, json, math, mimetypes, os, sqlite3, sys, tempfile, threading, zipfile
from collections import OrderedDict
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from bisect import bisect_left, bisect_right
from urllib.parse import unquote, urlsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

os.chdir(Path(__file__).resolve().parent)
os.umask(0o077)
Path("private").mkdir(exist_ok=True)
DB = "private/roam.sqlite"
try:
    IST = ZoneInfo("Asia/Kolkata")
except ZoneInfoNotFoundError:
    IST = dt.timezone(dt.timedelta(hours=5, minutes=30))
DIST_ROOT = Path("dist").resolve()
MAPS_ROOT = Path("maps").resolve()
CHUNK_SIZE = 65536
MAX_GZIP_CACHE_ENTRIES = 128
MAX_GZIP_FILE_BYTES = 16 * 1024 * 1024

MIME_TYPES = {
    ".pmtiles": "application/octet-stream",
    ".pbf": "application/x-protobuf",
    ".json": "application/json",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".tsv": "text/plain; charset=utf-8",
    ".webmanifest": "application/manifest+json",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ico": "image/x-icon",
}

COMPRESSIBLE_EXTS = {
    ".js",
    ".mjs",
    ".css",
    ".html",
    ".json",
    ".tsv",
    ".svg",
    ".webmanifest",
    ".pbf",
}

NO_CACHE_PATHS = {
    "/",
    "/index.html",
    "/sw.js",
    "/hub-manifest.json",
    "/device-version.js",
    "/manifest.webmanifest",
}

FONT_EXTS = {".woff", ".woff2", ".ttf", ".otf"}

CSP = (
    "default-src 'self'; script-src 'self'; worker-src 'self' blob:; "
    "child-src 'self' blob:; img-src 'self' data: blob:; "
    "style-src 'self' 'unsafe-inline'; connect-src 'self'; "
    "font-src 'self' data:; frame-ancestors 'none'; object-src 'none'; "
    "base-uri 'none'"
)

HUB_ORIGINS = set(filter(None, os.getenv("ROAM_HUB_ORIGIN", "").split(",")))

_events_lock = threading.Lock()
_events_cache = None  # (stamp, raw, gz, raw_etag, gz_etag)

_gzip_lock = threading.Lock()
_gzip_cache = OrderedDict()  # (path_str, mtime_ns, size) -> gz_bytes


def _invalidate_events_cache():
    global _events_cache
    with _events_lock:
        _events_cache = None


def _db_stamp():
    try:
        st = os.stat(DB)
        stamp = [st.st_mtime_ns, st.st_size]
    except FileNotFoundError:
        return None
    wal = DB + "-wal"
    try:
        wst = os.stat(wal)
        stamp.extend([wst.st_mtime_ns, wst.st_size])
    except FileNotFoundError:
        pass
    return tuple(stamp)


def _get_events_payload():
    global _events_cache
    stamp = _db_stamp()
    with _events_lock:
        if _events_cache is not None and _events_cache[0] == stamp:
            return _events_cache[1:]
    with sqlite3.connect(DB) as db:
        raw = (
            "["
            + ",".join(
                x[0]
                for x in db.execute(
                    "select body from events where id not like '[\"Path\"%'"
                )
            )
            + "]"
        ).encode()
    gz = gzip.compress(raw, compresslevel=4) if len(raw) > 1024 else None
    raw_tag = f'"{len(raw):x}-{stamp[0] if stamp else 0:x}"' if stamp else f'"{len(raw):x}"'
    gz_tag = f'"{len(raw):x}-{stamp[0] if stamp else 0:x}-gz"' if stamp else f'"{len(raw):x}-gz"'
    with _events_lock:
        _events_cache = (stamp, raw, gz, raw_tag, gz_tag)
    return raw, gz, raw_tag, gz_tag


def _get_gzipped_file(path, st):
    gz_sibling = Path(str(path) + ".gz")
    try:
        sst = gz_sibling.stat()
        if gz_sibling.is_file() and sst.st_mtime_ns >= st.st_mtime_ns:
            return gz_sibling.read_bytes()
    except OSError:
        pass
    if st.st_size > MAX_GZIP_FILE_BYTES:
        return None
    key = (str(path), st.st_mtime_ns, st.st_size)
    with _gzip_lock:
        cached = _gzip_cache.get(key)
        if cached is not None:
            _gzip_cache.move_to_end(key)
            return cached
    data = gzip.compress(path.read_bytes(), compresslevel=4)
    with _gzip_lock:
        _gzip_cache[key] = data
        _gzip_cache.move_to_end(key)
        while len(_gzip_cache) > MAX_GZIP_CACHE_ENTRIES:
            _gzip_cache.popitem(last=False)
    return data


def _mime_for(path):
    ext = path.suffix.lower()
    if ext in MIME_TYPES:
        return MIME_TYPES[ext]
    guessed, _ = mimetypes.guess_type(path.name)
    return guessed or "application/octet-stream"


def _etag_matches(header_value, etag):
    if not header_value:
        return False
    for part in header_value.split(","):
        candidate = part.strip()
        if candidate == "*" or candidate == etag:
            return True
        if candidate.startswith("W/") and candidate[2:].strip() == etag:
            return True
    return False


def _parse_range(header_value, size):
    """Parse a single HTTP byte range header. Returns (start, end) inclusive, or None."""
    if not header_value or not header_value.startswith("bytes="):
        return None
    spec = header_value[6:].strip()
    if not spec or "," in spec or "-" not in spec:
        return None
    start_s, end_s = spec.split("-", 1)
    start_s = start_s.strip()
    end_s = end_s.strip()
    if size <= 0:
        return None
    try:
        if not start_s:
            if not end_s:
                return None
            suffix = int(end_s)
            if suffix <= 0:
                return None
            return (max(0, size - suffix), size - 1)
        start = int(start_s)
        if start < 0 or start >= size:
            return None
        if not end_s:
            return (start, size - 1)
        end = int(end_s)
        if end < start:
            return None
        return (start, min(end, size - 1))
    except ValueError:
        return None


def _safe_resolve(root, raw_rel):
    """Safely resolve a URL-decoded relative path under root.

    Returns (path, status_code). status_code is 200 on success, or 403/404.
    """
    decoded = unquote(raw_rel)
    if "\x00" in decoded or "\\" in decoded:
        return None, 403
    if decoded.startswith("/"):
        return None, 403
    parts = [p for p in decoded.split("/") if p != ""]
    for p in parts:
        if p.startswith("."):
            return None, 403
    if not parts:
        return None, 404
    if not root.exists():
        return None, 404
    candidate = (root / "/".join(parts)).resolve()
    if not candidate.is_relative_to(root) or candidate == root:
        return None, 403
    rel_resolved = candidate.relative_to(root)
    if any(p.startswith(".") for p in rel_resolved.parts):
        return None, 403
    if not candidate.exists():
        return None, 404
    if not candidate.is_file():
        return None, 403
    return candidate, 200


def point(v):
    if isinstance(v, dict):
        if "latitudeE7" in v:
            return point([v["longitudeE7"] / 1e7, v["latitudeE7"] / 1e7])
        v = v.get("latLng") or v.get("location")
    if isinstance(v, str):
        v = v.replace("geo:", "").replace("°", "").split(",")[::-1]
    if not v:
        return
    x, y = map(float, v[:2])
    if abs(x) <= 180 and abs(y) <= 90 and (x or y):
        return [x, y]


def timestamp(s):
    if str(s).isdigit():
        return dt.datetime.fromtimestamp(
            int(s) / (1000 if len(str(s)) > 11 else 1), IST
        )
    return dt.datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(IST)


def records(data, name):
    if isinstance(data, dict) and "features" in data:
        kind = {
            "Reviews.json": "Review",
            "Saved Places.json": "Saved",
            "Labeled places.json": "Label",
        }.get(name)
        if not kind:
            return
        for f in data["features"]:
            p = f["properties"]
            yield (
                kind,
                p.get("date"),
                None,
                [point((f.get("geometry") or {}).get("coordinates"))],
                0,
                (p.get("location") or {}).get("name") or p.get("name") or kind,
            )
        return
    if isinstance(data, dict) and "geoDataExif" in data:
        g = data["geoDataExif"]
        yield (
            "Photo",
            data["creationTime"]["timestamp"],
            None,
            [point([g["longitude"], g["latitude"]])],
            0,
            name.removesuffix(".json"),
        )
        return
    segments = (
        data
        if isinstance(data, list)
        else data.get("semanticSegments", data.get("timelineObjects", []))
    )
    samples = sorted(
        (timestamp(p["time"]), point(p["point"]))
        for s in segments
        for p in s.get("timelinePath", [])
        if p.get("time") and point(p.get("point"))
    )
    times = [x[0] for x in samples]
    for s in segments:
        a = s.get("activity") or s.get("activitySegment")
        v = s.get("visit") or s.get("placeVisit")
        b = a or v or {}
        t = b.get("duration", s)
        start = (
            t.get("startTime") or t.get("startTimestamp") or t.get("startTimestampMs")
        )
        end = t.get("endTime") or t.get("endTimestamp") or t.get("endTimestampMs")
        if a:
            mode = (
                a.get("topCandidate", {}).get("type")
                or a.get("topCandidate", {}).get("activityType")
                or a.get("activityType")
                or "Travel"
            )
            pts = [point(a.get(k) or a.get(k + "Location")) for k in ["start", "end"]]
            if samples and start and end:
                pts[1:1] = [
                    p
                    for _, p in samples[
                        bisect_left(times, timestamp(start)) : bisect_right(
                            times, timestamp(end)
                        )
                    ]
                ]
            yield (
                "Trip",
                start,
                end,
                pts,
                float(a.get("distanceMeters") or a.get("distance") or 0),
                mode.replace("_", " ").title(),
            )
        elif v:
            l = v.get("location", {})
            yield (
                "Visit",
                start,
                end,
                [point(l or v.get("topCandidate", {}).get("placeLocation"))],
                0,
                l.get("name")
                or ("Visit" if not v.get("hierarchyLevel") else "Nested visit"),
            )
        elif s.get("timelinePath"):
            yield (
                "Path",
                start,
                end,
                [point(p["point"]) for p in s["timelinePath"]],
                0,
                "GPS path",
            )


def ingest(file, name):
    with sqlite3.connect(DB) as db:
        db.execute("create table if not exists events(id text primary key, body text)")
        before = db.execute("select count(*) from events").fetchone()[0]

        def read(f, n):
            for kind, start, end, pts, m, title in records(json.load(f), Path(n).name):
                if not all(pts) or not pts or not math.isfinite(m) or m < 0:
                    continue
                t = timestamp(start).isoformat() if start else ""
                e = timestamp(end).isoformat() if end else ""
                key = (
                    [kind, t] if kind in ["Trip", "Path"] else [kind, t, e, pts, title]
                )
                body = json.dumps(dict(kind=kind, t=t, end=e, p=pts, m=m, title=title))
                db.execute(
                    "insert into events values(?,?) on conflict(id) do update set body=excluded.body where body<>excluded.body",
                    (json.dumps(key), body),
                )

        if name.lower().endswith(".zip"):
            with zipfile.ZipFile(file) as z:
                for n in z.namelist():
                    if n.lower().endswith(".json") and (
                        "/Photos and videos/" in n
                        or n.endswith(
                            (
                                "Reviews.json",
                                "Saved Places.json",
                                "Labeled places.json",
                                "Timeline.json",
                                "location-history.json",
                            )
                        )
                        or "Semantic Location History/" in n
                    ):
                        with z.open(n) as f:
                            read(f, n)
        else:
            read(file, name)
        added = db.execute("select count(*) from events").fetchone()[0] - before
        updated = db.total_changes - added
    if added or updated:
        _invalidate_events_cache()
    return dict(added=added, updated=updated)


DEMO = sys.argv[1:] == ["--demo"]
PORT = int(os.getenv("PORT", "8753" if DEMO else "8752"))
ORIGIN = os.getenv("ROAM_ORIGIN", f"http://127.0.0.1:{PORT}")
OWNER = os.getenv("OWNER_LOGIN")
if ORIGIN.startswith("https://") and not OWNER:
    raise RuntimeError("Owner required")


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory="dist", **kwargs)

    def log_message(self, *args):
        pass

    def _req_path(self):
        return urlsplit(self.path).path

    def allowed(self):
        if self.headers.get("Host") != ORIGIN.split("//")[1] or (
            OWNER and self.headers.get("Tailscale-User-Login") != OWNER
        ):
            self.send_error(403)
            return False
        return True

    def end_headers(self):
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", CSP)
        origin = self.headers.get("Origin")
        if self._req_path() in {"/hub-manifest.json", "/health"} and origin in HUB_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        super().end_headers()

    def _accepts_gzip(self):
        return "gzip" in self.headers.get("Accept-Encoding", "")

    def _send_304(self, etag, cache_control, vary_encoding=False, accept_ranges=False):
        self.send_response(304)
        self.send_header("ETag", etag)
        self.send_header("Cache-Control", cache_control)
        if vary_encoding:
            self.send_header("Vary", "Accept-Encoding")
        if accept_ranges:
            self.send_header("Accept-Ranges", "bytes")
        self.end_headers()

    def reply(self, b, mime="application/json", private=True, head=False):
        self.send_response(200)
        self.send_header("Content-Type", mime)
        if len(b) > 1024 and self._accepts_gzip():
            b = gzip.compress(b, compresslevel=4)
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Vary", "Accept-Encoding")
        self.send_header(
            "Cache-Control", "no-store" if private else "private, max-age=3600"
        )
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        if not head:
            self.wfile.write(b)

    def _serve_events(self, head=False):
        raw, gz, raw_tag, gz_tag = _get_events_payload()
        use_gz = gz is not None and self._accepts_gzip()
        etag = gz_tag if use_gz else raw_tag
        if _etag_matches(self.headers.get("If-None-Match"), etag):
            return self._send_304(etag, "no-store", vary_encoding=gz is not None)
        body = gz if use_gz else raw
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("ETag", etag)
        self.send_header("Cache-Control", "no-store")
        if gz is not None:
            self.send_header("Vary", "Accept-Encoding")
        if use_gz:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if not head:
            self.wfile.write(body)

    def _serve_ranged_file(self, path, st, mime, cache_control, head=False):
        size = st.st_size
        etag = f'"{size:x}-{st.st_mtime_ns:x}"'
        range_header = self.headers.get("Range")
        if range_header is None:
            if _etag_matches(self.headers.get("If-None-Match"), etag):
                return self._send_304(etag, cache_control, accept_ranges=True)
            start, end = 0, size - 1
            status = 200
            length = size
        else:
            parsed = _parse_range(range_header, size)
            if parsed is None:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            start, end = parsed
            status = 206
            length = end - start + 1
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("ETag", etag)
        self.send_header("Cache-Control", cache_control)
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Length", str(length))
        self.end_headers()
        if head or length == 0:
            return
        try:
            with open(path, "rb") as f:
                f.seek(start)
                remaining = length
                while remaining > 0:
                    chunk = f.read(min(CHUNK_SIZE, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _serve_file_cached(self, path, st, mime, cache_control, accept_ranges=False, head=False):
        ext = path.suffix.lower()
        compressible = ext in COMPRESSIBLE_EXTS and st.st_size > 256
        gz = None
        if compressible and self._accepts_gzip():
            gz = _get_gzipped_file(path, st)
        raw_tag = f'"{st.st_size:x}-{st.st_mtime_ns:x}"'
        gz_tag = f'"{st.st_size:x}-{st.st_mtime_ns:x}-gz"'
        etag = gz_tag if gz is not None else raw_tag
        if _etag_matches(self.headers.get("If-None-Match"), etag):
            return self._send_304(
                etag, cache_control, vary_encoding=compressible, accept_ranges=accept_ranges
            )
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("ETag", etag)
        self.send_header("Cache-Control", cache_control)
        if accept_ranges:
            self.send_header("Accept-Ranges", "bytes")
        if compressible:
            self.send_header("Vary", "Accept-Encoding")
        if gz is not None:
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Content-Length", str(len(gz)))
            self.end_headers()
            if not head:
                try:
                    self.wfile.write(gz)
                except (BrokenPipeError, ConnectionResetError):
                    pass
            return
        self.send_header("Content-Length", str(st.st_size))
        self.end_headers()
        if head or st.st_size == 0:
            return
        try:
            with open(path, "rb") as f:
                while True:
                    chunk = f.read(CHUNK_SIZE)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _serve_map(self, req_path, head=False):
        rel = req_path[len("/maps/") :]
        if rel == "status":
            status_map = {
                key: (MAPS_ROOT / fname).is_file()
                for key, fname in (
                    ("world", "world-z6.pmtiles"),
                    ("india", "india.pmtiles"),
                    ("satellite", "satellite.pmtiles"),
                    ("terrain", "terrain.pmtiles"),
                )
            }
            status_map["demo"] = DEMO
            payload = json.dumps(status_map).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-cache")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            if not head:
                self.wfile.write(payload)
            return
        path, status = _safe_resolve(MAPS_ROOT, rel)
        if path is None:
            return self.send_error(status)
        st = path.stat()
        mime = _mime_for(path)
        ext = path.suffix.lower()
        if ext == ".pmtiles":
            return self._serve_ranged_file(
                path, st, mime, "private, max-age=604800, immutable", head=head
            )
        cache_control = "private, max-age=604800"
        if self.headers.get("Range") is not None:
            return self._serve_ranged_file(path, st, mime, cache_control, head=head)
        return self._serve_file_cached(
            path, st, mime, cache_control, accept_ranges=True, head=head
        )

    def _serve_static(self, req_path, head=False):
        if req_path == "/":
            rel = "index.html"
        else:
            rel = req_path.lstrip("/")
        path, status = _safe_resolve(DIST_ROOT, rel)
        if path is None:
            return self.send_error(status)
        st = path.stat()
        mime = _mime_for(path)
        if req_path in NO_CACHE_PATHS:
            cache_control = "no-cache"
        elif req_path.startswith("/assets/"):
            ext = path.suffix.lower()
            if ext == ".html":
                cache_control = "no-cache"
            elif ext in FONT_EXTS:
                cache_control = "private, max-age=604800"
            else:
                cache_control = "private, max-age=31536000, immutable"
        else:
            cache_control = "private, max-age=3600"
        return self._serve_file_cached(path, st, mime, cache_control, head=head)

    def _dispatch(self, head=False):
        if not self.allowed():
            return
        req_path = self._req_path()
        if req_path == "/health":
            return self.reply(b'{"ok":true}', head=head)
        if req_path == "/events":
            return self._serve_events(head=head)
        if req_path.startswith("/maps/"):
            return self._serve_map(req_path, head=head)
        if req_path == "/import":
            return self.send_error(405)
        return self._serve_static(req_path, head=head)

    def do_GET(self):
        self._dispatch(head=False)

    def do_HEAD(self):
        self._dispatch(head=True)

    def do_POST(self):
        if not self.allowed():
            return
        if DEMO:
            return self.send_error(403)
        if self.headers.get("Origin") != ORIGIN or self._req_path() != "/import":
            return self.send_error(403)
        try:
            with tempfile.TemporaryFile() as f:
                left = int(self.headers["Content-Length"])
                if not 0 < left <= 2**31:
                    return self.send_error(413)
                while left:
                    chunk = self.rfile.read(min(left, 1048576))
                    if not chunk:
                        raise ValueError
                    f.write(chunk)
                    left -= len(chunk)
                f.seek(0)
                self.reply(json.dumps(ingest(f, self.headers["X-File"])).encode())
        except Exception:
            self.send_error(400)


if __name__ == "__main__":
    if DEMO:
        tmp = tempfile.TemporaryDirectory()
        DB = str(Path(tmp.name) / "demo.sqlite")
        with open("examples/demo.json", "rb") as f:
            ingest(f, "demo.json")
    elif len(sys.argv) > 1:
        for arg in sys.argv[1:]:
            with open(arg, "rb") as f:
                print(ingest(f, arg))
        sys.exit(0)
    if not (DIST_ROOT / "index.html").is_file():
        sys.exit("Run pnpm build before starting Roam.")
    with sqlite3.connect(DB) as db:
        db.execute("create table if not exists events(id text primary key,body text)")
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print("Open", ORIGIN + "/", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()
