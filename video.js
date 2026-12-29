import * as mp4 from "mp4-muxer";
import * as webm from "webm-muxer";
import { renderer, counter, month, current } from "./atlas.js";
import { mountRoamMap, probeArchives } from "./map-engine.js";

export function exportDimensions(format, quality = "1080p") {
  const hd = quality !== "720p";
  if (format === "Portrait") return hd ? [1080, 1920] : [720, 1280];
  if (format === "Square") return hd ? [1080, 1080] : [960, 960];
  return hd ? [1920, 1080] : [1280, 720];
}

async function pickEncoderConfig(width, height, fps, quality) {
  const bitrate =
    quality === "720p"
      ? width === height
        ? 4_200_000
        : 3_800_000
      : width === height
        ? 6_500_000
        : 7_200_000;
  const candidates = [
    // Prefer H.264 High -> Main -> Baseline with hardware acceleration
    { codec: "avc1.64002a", container: "mp4", muxCodec: "avc" }, // High L4.2
    { codec: "avc1.640028", container: "mp4", muxCodec: "avc" }, // High L4.0
    { codec: "avc1.4d002a", container: "mp4", muxCodec: "avc" }, // Main L4.2
    { codec: "avc1.4d0028", container: "mp4", muxCodec: "avc" }, // Main L4.0
    { codec: "avc1.420028", container: "mp4", muxCodec: "avc" }, // Baseline L4.0
    { codec: "avc1.42001f", container: "mp4", muxCodec: "avc" }, // Baseline L3.1
    { codec: "vp09.00.40.08", container: "webm", muxCodec: "V_VP9" },
    { codec: "vp8", container: "webm", muxCodec: "V_VP8" },
  ];
  for (const cand of candidates) {
    for (const hw of ["prefer-hardware", "no-preference"]) {
      const cfg = {
        codec: cand.codec,
        width,
        height,
        bitrate,
        framerate: fps,
        hardwareAcceleration: hw,
        latencyMode: "quality",
        ...(cand.container === "mp4" ? { avc: { format: "avc" } } : {}),
      };
      try {
        const res = await VideoEncoder.isConfigSupported(cfg);
        if (res.supported) return { config: res.config || cfg, ...cand };
      } catch {
        // Try next candidate
      }
    }
  }
  throw new Error("No supported VideoEncoder codec found");
}

function drawHudPill(ctx, w, h, m, t, { bright }) {
  const portrait = h > w;
  const scale = portrait ? w / 720 : h / 720;
  const paper = bright ? "#0b2028" : "#fffdf4";
  const text = bright ? "#f1fff9" : "#103e37";
  const center = portrait ? w / 2 : 0;
  const x = portrait ? center : Math.round(w * 0.045);
  const y = portrait ? h * 0.085 : h * 0.06;
  const size = Math.round((portrait ? 60 : 48) * scale);
  const boxW = Math.round((portrait ? 430 : 300) * scale);
  const boxH = Math.round((portrait ? 140 : 118) * scale);
  const padX = portrait ? boxW / 2 : Math.round(22 * scale);

  ctx.save();
  ctx.textAlign = portrait ? "center" : "left";
  ctx.fillStyle = paper + "eb";
  ctx.shadowColor = "rgba(8, 28, 41, 0.18)";
  ctx.shadowBlur = Math.round(24 * scale);
  ctx.shadowOffsetY = Math.round(6 * scale);
  ctx.beginPath();
  ctx.roundRect(x - padX, y - Math.round(16 * scale), boxW, boxH, Math.round(22 * scale));
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillStyle = text;
  ctx.font = `600 ${size}px "Fraunces Variable", Georgia, serif`;
  ctx.fillText(counter(m) + " km", x, y + size, boxW - Math.round(44 * scale));
  ctx.font = `600 ${Math.round((portrait ? 27 : 22) * scale)}px "Manrope Variable", system-ui`;
  ctx.fillText(month(t), x, y + size + Math.round((portrait ? 41 : 33) * scale));
  ctx.restore();
}

function waitDequeue(encoder, limit = 8) {
  if (encoder.encodeQueueSize <= limit) return Promise.resolve();
  return new Promise((resolve) => {
    const check = () => {
      if (encoder.state === "closed" || encoder.encodeQueueSize <= limit) {
        encoder.removeEventListener?.("dequeue", check);
        resolve();
      }
    };
    if (encoder.addEventListener) {
      encoder.addEventListener("dequeue", check);
    } else {
      const prev = encoder.ondequeue;
      encoder.ondequeue = () => {
        prev?.();
        if (encoder.state === "closed" || encoder.encodeQueueSize <= limit) {
          encoder.ondequeue = prev;
          resolve();
        }
      };
    }
    // Safety fallback in case a browser never fires dequeue on error/close
    setTimeout(() => resolve(), 250);
  });
}

export async function record(
  mapData,
  track,
  trace,
  duration,
  report,
  format,
  labels,
  appearance,
  { quality = "1080p", signal } = {},
) {
  if (typeof VideoEncoder === "undefined") {
    throw new Error("WebCodecs VideoEncoder unavailable");
  }
  await document.fonts?.ready;
  const [width, height] = exportDimensions(format, quality);
  const fps = 24;
  const count = duration * fps;
  const chosen = await pickEncoderConfig(width, height, fps, quality);
  const lib = chosen.container === "mp4" ? mp4 : webm;
  const target = new lib.ArrayBufferTarget();
  const mux = new lib.Muxer({
    target,
    video: {
      codec: chosen.muxCodec,
      width,
      height,
      frameRate: fps,
    },
    ...(chosen.container === "mp4" ? { fastStart: "in-memory" } : {}),
  });

  const outCanvas = document.createElement("canvas");
  outCanvas.width = width;
  outCanvas.height = height;
  const outCtx = outCanvas.getContext("2d", { alpha: false });

  const bright = appearance.dark || appearance.style === "Satellite";
  const availability = await probeArchives();
  const useMapLibre = !!(availability.world || availability.india);

  let hostEl = null;
  let glMap = null;
  let drawFallback = null;

  if (useMapLibre) {
    hostEl = document.createElement("div");
    hostEl.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;height:${height}px;pointer-events:none;opacity:0;z-index:-1;`;
    document.body.appendChild(hostEl);
    glMap = mountRoamMap(hostEl, {
      mapData,
      availability,
      style: appearance.style,
      dark: appearance.dark,
      labels,
      motion: appearance.motion,
      video: true,
      pixelRatio: 1,
      preserveDrawingBuffer: true,
      interactive: false,
    });
    await glMap.waitIdle(6000);
    glMap.setTrack(track, {
      trace,
      cameraMode: appearance.camera,
      duration,
    });
    glMap.applyFrame(0, true);
    await glMap.waitIdle(5000);
  } else {
    drawFallback = renderer(
      outCanvas,
      mapData,
      track,
      { x: 0, y: 0, z: 1 },
      trace,
      true,
      labels,
      appearance,
    );
  }

  let failure;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => mux.addVideoChunk(chunk, meta),
    error: (e) => {
      failure = e;
    },
  });

  const frameDur = Math.round(1e6 / fps);
  let lastReport = 0;

  try {
    encoder.configure(chosen.config);
    for (let i = 0; i < count; i++) {
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      if (failure) throw failure;
      const progress = Math.min(1, i / Math.max(1, count - fps));
      if (glMap) {
        glMap.applyFrame(progress, true);
        // Wait for vector/raster tiles only on the first frame or when moving camera
        if (i === 0 || appearance.camera !== "Fixed") {
          await glMap.waitIdle(1200);
        } else {
          glMap.map.triggerRepaint();
          await new Promise((r) => requestAnimationFrame(r));
        }
        outCtx.drawImage(glMap.getCanvas(), 0, 0, width, height);
        const { e, m } = current(track, progress);
        if (e) drawHudPill(outCtx, width, height, m, e.t, { bright });
      } else {
        drawFallback(progress);
      }

      const frame = new VideoFrame(outCanvas, {
        timestamp: Math.round((i * 1e6) / fps),
        duration: frameDur,
      });
      encoder.encode(frame, { keyFrame: i % 48 === 0 });
      frame.close();

      if (encoder.encodeQueueSize > 8) {
        await waitDequeue(encoder, 4);
      }
      const now = performance.now();
      if (now - lastReport > 120 || i === count - 1) {
        lastReport = now;
        report(Math.floor(((i + 1) / count) * 100));
        // Yield a macrotask briefly so UI paints progress & cancel button stays responsive
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    await encoder.flush();
    mux.finalize();

    const ext = chosen.container;
    const blob = new Blob([target.buffer], { type: "video/" + ext });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download =
      "Roam-" +
      track.legs[0].t.slice(0, 10) +
      "-to-" +
      track.legs.at(-1).t.slice(0, 10) +
      "-" +
      quality +
      "." +
      ext;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    return { codec: chosen.config.codec, width, height, bytes: blob.size, ext };
  } finally {
    if (encoder.state !== "closed") encoder.close();
    if (glMap) glMap.destroy();
    if (hostEl) hostEl.remove();
  }
}
