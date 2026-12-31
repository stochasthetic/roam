// Projected coordinates are in 360-degree Web Mercator units, y positive south.
const tile = 4096;

const clamp = (x, min, max) => Math.min(max, Math.max(min, x));

export function extent(legs) {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const leg of legs) {
    for (const [x, y] of leg.points) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return { left, top, right, bottom };
}

// Always fetch the same compressed set, irrespective of the user's location.
// Decode just the area of interest instead of allocating a 1 GiB world canvas.
let pack;
export async function localDetail(box, url, signal) {
  if (!pack) {
    pack = Promise.all(
      Array.from({ length: 20 }, async (_, i) => {
        const file =
          i < 16
            ? "earth-" + (i % 4) + Math.floor(i / 4)
            : "south-" + (i % 2) + Math.floor((i - 16) / 2);
        const response = await fetch(url(file + ".jpg"));
        if (!response.ok) throw Error("Map pack unavailable");
        return response.blob();
      }),
    ).catch((e) => {
      pack = null;
      throw e;
    });
  }
  const blobs = await pack;
  signal.throwIfAborted();
  const south =
    box.left >= 55 &&
    box.right <= 110 &&
    box.top >= -52 &&
    box.bottom <= 3 &&
    Math.max(box.right - box.left, box.bottom - box.top) < 18;
  const originX = south ? 55 : -180,
    originY = south ? -52 : -180,
    columns = south ? 2 : 4;
  const size = 3072;
  const scale = tile / (south ? 27.5 : 90);
  const offset = (a, b, origin) =>
    clamp(
      Math.round(((a + b) / 2 - origin) * scale - size / 2),
      0,
      tile * columns - size,
    );
  const x = offset(box.left, box.right, originX),
    y = offset(box.top, box.bottom, originY);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  for (let i = 0; i < columns * columns; i++) {
    const dx = (i % columns) * tile - x,
      dy = Math.floor(i / columns) * tile - y;
    if (dx >= size || dy >= size || dx + tile <= 0 || dy + tile <= 0) continue;
    const sx = Math.max(0, -dx),
      sy = Math.max(0, -dy);
    const img = await createImageBitmap(
      blobs[south ? i + 16 : i],
      sx,
      sy,
      Math.min(tile - sx, size - dx - sx),
      Math.min(tile - sy, size - dy - sy),
    );
    ctx.drawImage(img, dx + sx, dy + sy);
    img.close();
    signal.throwIfAborted();
  }
  return {
    image: canvas,
    x: x / scale + originX,
    y: y / scale + originY,
    side: size / scale,
    south,
  };
}

// This option is explicitly requested for one selection. Send only a broad
// square on a fixed grid. No Timeline file, timestamps or waypoints.
export function region(box) {
  const span = Math.max(box.right - box.left, box.bottom - box.top);
  const side = Math.max(20, Math.ceil((span * 1.5 + 5) / 5) * 5);
  if (side > 45 || !Number.isFinite(span)) return null;
  const start = (a, b) =>
    clamp(Math.round((a + b - side) / 2 / 5) * 5, -180, 180 - side);
  const x = start(box.left, box.right),
    y = start(box.top, box.bottom);
  const bounds = [x, -y - side, x + side, -y]
    .map((n) => Math.round(n * 111319.49079327358))
    .join(",");
  return {
    x,
    y,
    side,
    url:
      "https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=BlueMarble_ShadedRelief_Bathymetry&STYLES=&FORMAT=image/jpeg&SRS=EPSG:3857&BBOX=" +
      bounds +
      "&WIDTH=4096&HEIGHT=4096",
  };
}

export async function downloadRegion(area, signal) {
  const response = await fetch(area.url, {
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
  });
  if (
    !response.ok ||
    !response.headers.get("content-type")?.startsWith("image/jpeg")
  )
    throw Error("Imagery unavailable");
  const image = await createImageBitmap(await response.blob());
  if (image.width !== 4096 || image.height !== 4096)
    throw Error("Incomplete image");
  return { ...area, image };
}
