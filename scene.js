// The picture already in the camera: a dusk sky, bare trees and a utility pole, drawn in code.
import { rng } from './sensor.js';

export function drawScene(w = 1200, h = 900) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const r = rng(12);
  const grid = Float32Array.from({ length: 65536 }, () => r());
  const smooth = (t) => t * t * (3 - 2 * t);
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = smooth(x - xi), fy = smooth(y - yi);
    const at = (a, b) => grid[((b & 255) << 8) | (a & 255)];
    const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * fx;
    const low = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * fx;
    return top + (low - top) * fy;
  };
  const fbm = (x, y) => {
    let v = 0, a = 0.5;
    for (let i = 0; i < 6; i++) { v += a * noise(x, y); x = x * 2.03 + 17; y = y * 2.03 + 9; a /= 2; }
    return v;
  };
  const im = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = y / h, u = x / w;
    const warp = fbm(u * 3 + 5, v * 5);
    const cloud = Math.min(1, Math.max(0, (fbm(u * 3 + warp * 1.4, v * 7 + warp) - 0.4) * 3.4));
    const lit = Math.max(0, 1 - Math.hypot(u - 0.68, (v - 0.72) * 1.3) * 1.15);
    const sky = [70 + 150 * v + 50 * lit, 118 + 70 * v + 40 * lit, 190 - 45 * v];
    const puff = [150 + 105 * lit, 142 + 85 * lit, 152 + 35 * lit];
    const o = (y * w + x) * 4;
    for (let k = 0; k < 3; k++) im.data[o + k] = sky[k] + (puff[k] - sky[k]) * cloud;
    im.data[o + 3] = 255;
  }
  g.putImageData(im, 0, 0);

  g.strokeStyle = g.fillStyle = '#14110f';
  g.lineCap = 'round';
  const branch = (x, y, len, ang, wide) => {
    if (wide < 0.6 || len < 4) return;
    const bx = x + Math.cos(ang) * len, by = y + Math.sin(ang) * len;
    g.lineWidth = wide;
    g.beginPath(); g.moveTo(x, y);
    g.quadraticCurveTo((x + bx) / 2 + (r() - 0.5) * len * 0.25, (y + by) / 2, bx, by); g.stroke();
    const n = r() < 0.35 ? 3 : 2;
    for (let i = 0; i < n; i++) branch(bx, by, len * (0.68 + r() * 0.2), ang + (r() - 0.5) * 1.35, wide * (0.6 + r() * 0.13));
  };
  g.beginPath(); g.moveTo(0, h);
  for (let x = 0; x <= w; x += 6) g.lineTo(x, h * 0.9 - fbm(x / 90, 3) * h * 0.09 - noise(x / 9, 8) * 9);
  g.lineTo(w, h); g.fill();
  branch(w * 0.2, h * 0.95, h * 0.2, -1.5, 24);
  branch(w * 0.93, h * 0.95, h * 0.14, -1.7, 15);
  const px = w * 0.6;
  g.fillRect(px - 6, h * 0.2, 12, h * 0.75);
  g.fillRect(px - 75, h * 0.26, 150, 8);
  g.fillRect(px - 55, h * 0.33, 110, 7);
  g.fillRect(px + 8, h * 0.38, 20, 42);
  g.lineWidth = 2;
  for (const [dx, y] of [[-70, 0.255], [-30, 0.255], [30, 0.255], [70, 0.255], [-50, 0.325], [50, 0.325]]) {
    g.beginPath(); g.moveTo(-20, h * (y - 0.13));
    g.quadraticCurveTo(px * 0.55, h * (y + 0.05), px + dx, h * y);
    g.quadraticCurveTo(w * 0.85, h * (y + 0.09), w + 20, h * (y - 0.02)); g.stroke();
  }
  return c;
}
