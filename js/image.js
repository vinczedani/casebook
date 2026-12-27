// Pixel and geometry helpers for the detector. Pure functions on
// {data, width, height} RGBA images, so they run in a worker and in Node.

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const median = (a) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[s.length >> 1];
};

export function toGray({ data, width, height }) {
  const g = new Float32Array(width * height);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) {
    g[i] = 0.3 * data[j] + 0.59 * data[j + 1] + 0.11 * data[j + 2] + 1;
  }
  return g;
}

export function boxBlur(src, w, h, r) {
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += src[y * w + x];
      I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      out[y * w + x] = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

// Homography mapping the unit square to quad [tl,tr,br,bl].
function squareToQuad(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const h = (dx1 * dy3 - dx3 * dy1) / det;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
}

// p = 8 corner coordinates, 4 bulges (top, right, bottom, left) in pixels, and
// 2 stretches (across, down) in 1/1000: book pages curl, so sides bow and
// squares get narrower towards the spine.
export function makeWarp(p) {
  const H = squareToQuad([[p[0], p[1]], [p[2], p[3]], [p[4], p[5]], [p[6], p[7]]]);
  const bt = p[8] || 0, br = p[9] || 0, bb = p[10] || 0, bl = p[11] || 0;
  const su = (p[12] || 0) / 1000, sv = (p[13] || 0) / 1000;
  return (u, v, out) => {
    u += su * 4 * u * (1 - u);
    v += sv * 4 * v * (1 - v);
    const d = H[6] * u + H[7] * v + 1;
    const cu = 4 * u * (1 - u), cv = 4 * v * (1 - v);
    out[0] = (H[0] * u + H[1] * v + H[2]) / d + cv * (bl * (1 - u) + br * u);
    out[1] = (H[3] * u + H[4] * v + H[5]) / d + cu * (bt * (1 - v) + bb * v);
    return out;
  };
}

// Straightens the region `p` into a picture. Margins are shares of the region.
export function rectify(img, p, width, height, marginX = 0, marginY = marginX) {
  const { data, width: w, height: h } = img;
  const warp = makeWarp(p);
  const out = new Uint8ClampedArray(width * height * 4);
  const pt = [0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      warp(((x + 0.5) / width) * (1 + 2 * marginX) - marginX, ((y + 0.5) / height) * (1 + 2 * marginY) - marginY, pt);
      const fx = clamp(pt[0], 0, w - 1.001), fy = clamp(pt[1], 0, h - 1.001);
      const x0 = fx | 0, y0 = fy | 0, ax = fx - x0, ay = fy - y0;
      const i = (y0 * w + x0) * 4, o = (y * width + x) * 4;
      const r = Math.min(4, w * 4);
      for (let c = 0; c < 3; c++) {
        out[o + c] =
          (data[i + c] * (1 - ax) + data[i + r + c] * ax) * (1 - ay) +
          (data[i + w * 4 + c] * (1 - ax) + data[i + w * 4 + r + c] * ax) * ay;
      }
      out[o + 3] = 255;
    }
  }
  return { data: out, width, height };
}
