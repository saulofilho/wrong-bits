// A simulated 12-bit CCD camera whose wiring can be disturbed.
// photo -> linear light -> Bayer mosaic -> [clocks] -> ADC -> [data lines] -> demosaic -> JPEG look
// The picture is only wrecked where a real camera would be: before the colours are rebuilt.

const MAX = 4095;
const WB = [2.0, 1.0, 1.6]; // red, green, blue gains the processor applies after the sensor
const TO_LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  TO_LINEAR[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
const TO_SRGB = new Uint8ClampedArray(4096);
for (let i = 0; i < 4096; i++) {
  const c = i / 4095;
  TO_SRGB[i] = Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
}

// Gaussian noise table, so that every pixel costs one lookup.
const NOISE = new Float32Array(65536);
{
  const r = rng(1999);
  for (let i = 0; i < NOISE.length; i++) {
    NOISE[i] = Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.28318 * r());
  }
}

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// What the processor reads when the sensor sends the number v down twelve wires.
export function readBus(v, s) {
  let b = v;
  const get = (n) => (b >> n) & 1;
  const set = (n, x) => { b = (b & ~(1 << n)) | (x << n); };
  const swap = (m, n) => { const t = get(m); set(m, get(n)); set(n, t); };
  if (s.swapA) swap(11, 8);
  if (s.swapB) swap(10, 7);
  if (s.invert) set(9, get(9) ^ 1);
  if (s.short) { const x = get(11) & get(9); set(11, x); set(9, x); }
  if (s.open11) set(11, 0);
  if (s.open10) set(10, 0);
  return b;
}

// src: RGBA bytes. Returns RGBA bytes of the same size. s: switches and wheels. seed moves the noise.
export function expose(src, w, h, s, seed = 0) {
  const on = s.bend;
  const raw = new Float32Array(w * h);
  const gain = MAX * 2 ** s.gain;
  const unit = Math.max(1, w / 1200); // keeps glitch size the same in previews and full-size photos
  const channel = [0, 1, 1, 2]; // RGGB

  // Light falls on the mosaic: each photosite sees one colour only.
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const c = channel[(y & 1) * 2 + (x & 1)];
      const v = (TO_LINEAR[src[i * 4 + c]] / WB[c]) * gain;
      raw[i] = v + NOISE[(i * 7919 + seed * 104729 + (i >> 9) * 31) & 65535] * (3 + Math.sqrt(v) * 0.5);
    }
  }

  if (on && s.column) leakColumns(raw, w, h, unit, s.leak);
  if (on && s.row) slipRows(raw, w, h, unit, s.leak);

  // The converter: a number from 0 to 4095, then the bent wires.
  const lut = new Uint16Array(MAX + 1);
  const bias = on ? Math.round(s.bias * MAX) : 0;
  for (let v = 0; v <= MAX; v++) lut[v] = on ? readBus(Math.min(MAX, v + bias), s) : v;
  const hist = new Uint32Array(MAX + 1);
  for (let i = 0; i < raw.length; i++) {
    const v = raw[i];
    const n = lut[v < 0 ? 0 : v > MAX ? MAX : v | 0];
    raw[i] = n;
    hist[n]++;
  }

  // Auto exposure: the camera stretches whatever it was given, and does not know that it is wrong.
  let level = MAX;
  if (on) {
    let left = raw.length * 0.02;
    while (level > 256 && (left -= hist[level]) > 0) level--;
  }
  return develop(raw, w, h, level, on && s.phase ? 1 : 0, on ? s.colour : 1);
}

// Vertical clock: charge that should move down one step stays behind and smears along its column.
function leakColumns(raw, w, h, unit, amount) {
  const sorted = [];
  const step = Math.max(1, Math.floor(raw.length / 4000));
  for (let i = 0; i < raw.length; i += step) sorted.push(raw[i]);
  sorted.sort((a, b) => a - b);
  const trip = sorted[Math.floor(sorted.length * 0.62)];
  const r = rng(77);
  const lengths = new Float32Array(Math.ceil(w / unit / 2) + 2);
  for (let i = 0; i < lengths.length;) {
    const wide = 1 + Math.floor(r() ** 2 * 9);
    const len = r() ** 2.4 * h * amount * 1.3;
    for (let k = 0; k < wide && i < lengths.length; k++) lengths[i++] = len * (0.93 + 0.07 * r());
  }
  for (let x = 0; x < w; x++) {
    const reach = lengths[Math.floor((x >> 1) / unit)];
    for (let odd = 0; odd < 2; odd++) { // the two rows of the mosaic hold different colours
      let held = 0, left = 0;
      let y = h - 1;
      if ((y & 1) !== odd) y--;
      for (; y >= 0; y -= 2) {
        const i = y * w + x;
        if (left > 0) { raw[i] = held; left -= 2; }
        else if (raw[i] > trip) { held = raw[i]; left = reach; }
      }
    }
  }
}

// Horizontal clock: lost pulses make bands of rows start late.
function slipRows(raw, w, h, unit, amount) {
  const r = rng(41);
  const line = new Float32Array(w);
  let y = 0;
  while (y < h) {
    const band = Math.ceil((2 + r() ** 3 * 90) * unit);
    const slip = r() < 0.45 ? 0 : Math.round((r() - 0.5) * w * amount * 0.5);
    for (let k = 0; k < band && y < h; k++, y++) {
      if (!slip) continue;
      const at = y * w;
      for (let x = 0; x < w; x++) line[x] = raw[at + ((x + slip) % w + w) % w];
      raw.set(line, at);
    }
  }
}

// Rebuild colour from the mosaic (bilinear), then white balance, saturation and gamma.
function develop(raw, w, h, level, phase, colour) {
  const out = new Uint8ClampedArray(w * h * 4);
  const kr = (WB[0] / level) * 4095, kg = (WB[1] / level) * 4095, kb = (WB[2] / level) * 4095;
  for (let y = 0; y < h; y++) {
    const up = (y > 0 ? y - 1 : 1) * w, dn = (y < h - 1 ? y + 1 : h - 2) * w, at = y * w;
    for (let x = 0; x < w; x++) {
      const l = x > 0 ? x - 1 : 1, q = x < w - 1 ? x + 1 : w - 2;
      const c = raw[at + x];
      const sides = (raw[at + l] + raw[at + q]) / 2;
      const ends = (raw[up + x] + raw[dn + x]) / 2;
      const px = (x + phase) & 1; // a lost clock pulse: every colour is filed one place over
      let r, g, b;
      if (y & 1) {
        if (px) { b = c; g = (sides + ends) / 2; r = (raw[up + l] + raw[up + q] + raw[dn + l] + raw[dn + q]) / 4; }
        else { g = c; b = sides; r = ends; }
      } else if (px) { g = c; r = sides; b = ends; }
      else { r = c; g = (sides + ends) / 2; b = (raw[up + l] + raw[up + q] + raw[dn + l] + raw[dn + q]) / 4; }
      r *= kr; g *= kg; b *= kb;
      const luma = 0.3 * r + 0.59 * g + 0.11 * b;
      r = luma + (r - luma) * colour; g = luma + (g - luma) * colour; b = luma + (b - luma) * colour;
      const o = (at + x) * 4;
      out[o] = TO_SRGB[r < 0 ? 0 : r > 4095 ? 4095 : r | 0];
      out[o + 1] = TO_SRGB[g < 0 ? 0 : g > 4095 ? 4095 : g | 0];
      out[o + 2] = TO_SRGB[b < 0 ? 0 : b > 4095 ? 4095 : b | 0];
      out[o + 3] = 255;
    }
  }
  return out;
}
