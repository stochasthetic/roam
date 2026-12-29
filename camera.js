// Sample in replay time, not wall time, so scrubbing and export use the same shot.
export function camera(seconds, point, width, height, overview, maxZoom) {
  const count = Math.ceil(seconds * 48);
  const samples = Array.from({ length: count + 1 }, (_, i) => point(i / count));
  const radius = Math.min(30, Math.ceil(count * 0.09));
  const frames = samples.map((_, i) => {
    let x = 0,
      y = 0,
      total = 0;
    for (let j = -radius; j <= radius; j++) {
      const p = samples[Math.max(0, Math.min(count, i + j))];
      const weight = 1 + Math.cos((Math.PI * j) / radius);
      x += p[0] * weight;
      y += p[1] * weight;
      total += weight;
    }
    x /= total;
    y /= total;
    let zoom = maxZoom;
    for (
      let j = Math.max(0, i - radius);
      j <= Math.min(count, i + radius);
      j++
    ) {
      const [a, b] = samples[j];
      zoom = Math.min(
        zoom,
        (width * 0.33) / Math.abs(x - a),
        (height * 0.27) / Math.abs(y - b),
      );
    }
    return [x, y, Math.log(zoom)];
  });
  // Anticipate fast crossings, limit zoom velocity, then ease back to the whole route.
  const limit = 1.5 / 48;
  for (let i = 1; i <= count; i++)
    frames[i][2] = Math.min(frames[i][2], frames[i - 1][2] + limit);
  for (let i = count - 1; i >= 0; i--)
    frames[i][2] = Math.min(frames[i][2], frames[i + 1][2] + limit);
  const smooth = frames.map((p, i) => {
    const window = frames.slice(Math.max(0, i - 8), i + 9);
    return [p[0], p[1], window.reduce((s, q) => s + q[2], 0) / window.length];
  });
  return (progress) => {
    const i = Math.min(count - 1, Math.floor(progress * count));
    const [x, y, z] = smooth[i].map(
      (a, k) => a + (smooth[i + 1][k] - a) * (progress * count - i),
    );
    const f = Math.max(0, 1 - (1 - progress) * Math.max(6, seconds / 1.25));
    const ease = f * f * (3 - 2 * f);
    const scale = Math.exp(z) * (1 - ease) + overview[2] * ease;
    // Blend in screen space so the last stop stays visible during the pullback.
    const mix = (ease * overview[2]) / scale;
    return [x + (overview[0] - x) * mix, y + (overview[1] - y) * mix, scale];
  };
}
