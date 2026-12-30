import { expose } from './sensor.js';
import { drawScene } from './scene.js';

const PREVIEW = 1100, LIVE = 640, FULL = 4000; // longest side, in pixels
const $ = (s) => document.querySelector(s);
const lcd = $('#lcd'), view = lcd.getContext('2d');
const work = document.createElement('canvas');
const pen = work.getContext('2d', { willReadFrequently: true });
const video = document.createElement('video');
video.playsInline = video.muted = true;

const START = {
  bend: true, open11: false, open10: false, swapA: false, swapB: true, invert: false, short: false,
  phase: false, row: false, column: false, gain: 0.3, bias: 0, leak: 0.5, colour: 1.7,
};
const s = { ...START };
let source = null, stream = null, frame = 0, queued = false;

const sizeOf = (src) => [src.videoWidth || src.width, src.videoHeight || src.height];

function shoot(limit, canvas) {
  const src = stream ? video : source;
  const [sw, sh] = sizeOf(src);
  if (!sw) return false;
  const k = Math.min(1, limit / Math.max(sw, sh));
  const w = Math.max(2, Math.round(sw * k)), h = Math.max(2, Math.round(sh * k));
  work.width = w; work.height = h;
  pen.drawImage(src, 0, 0, w, h);
  const px = pen.getImageData(0, 0, w, h);
  px.data.set(expose(px.data, w, h, s, stream ? frame : 0));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  canvas.getContext('2d').putImageData(px, 0, 0);
  return true;
}

function render() {
  if (queued || stream) return; // the live view already redraws itself
  queued = true;
  requestAnimationFrame(() => { queued = false; if (!stream) shoot(PREVIEW, lcd); });
}

function live() {
  if (!stream) return;
  frame++;
  shoot(LIVE, lcd);
  requestAnimationFrame(live);
}

const say = (t) => { $('#say').textContent = t; };

function sync() {
  for (const b of document.querySelectorAll('[data-sw]')) b.setAttribute('aria-checked', s[b.dataset.sw]);
  for (const i of document.querySelectorAll('[data-dial]')) i.value = s[i.dataset.dial];
  document.body.classList.toggle('bent', s.bend);
  render();
}

for (const b of document.querySelectorAll('[data-sw]')) {
  b.addEventListener('click', () => {
    const k = b.dataset.sw;
    s[k] = !s[k];
    if (k !== 'bend') s.bend = true; // touching a wire wakes the bend
    sync();
  });
}
for (const i of document.querySelectorAll('[data-dial]')) {
  i.addEventListener('input', () => { s[i.dataset.dial] = +i.value; render(); });
  i.addEventListener('dblclick', () => { s[i.dataset.dial] = START[i.dataset.dial]; sync(); });
}

$('#shake').addEventListener('click', () => {
  const chance = { open11: 0.5, open10: 0.35, swapA: 0.4, swapB: 0.4, invert: 0.4, short: 0.25, phase: 0.35, row: 0.12, column: 0.25 };
  for (const k in chance) s[k] = Math.random() < chance[k];
  if (!['open11', 'open10', 'swapA', 'swapB', 'invert', 'short'].some((k) => s[k])) s.open11 = true;
  s.bend = true;
  s.gain = +(Math.random() * 1.6 - 0.3).toFixed(2);
  s.bias = +(Math.random() * 0.25).toFixed(2);
  s.leak = +(0.2 + Math.random() * 0.7).toFixed(2);
  sync();
});

function stopLive() {
  if (!stream) return;
  stream.getTracks().forEach((t) => t.stop());
  stream = null; video.srcObject = null;
  $('#live').textContent = 'Use camera';
}

async function load(file) {
  if (!file) return;
  try {
    const img = await createImageBitmap(file);
    stopLive();
    source = img;
    say(`${file.name}, ${img.width} × ${img.height}`);
    render();
  } catch {
    say('This browser cannot open that file. Try a JPEG, PNG or WebP.');
  }
}
$('#file').addEventListener('change', (e) => { load(e.target.files[0]); e.target.value = ''; });
addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('drop'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', (e) => {
  e.preventDefault(); document.body.classList.remove('drop'); load(e.dataTransfer.files[0]);
});
addEventListener('paste', (e) => load([...e.clipboardData.files][0]));

$('#live').addEventListener('click', async () => {
  if (stream) { stopLive(); render(); say('Live view off.'); return; }
  try {
    const got = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
    video.srcObject = got;
    await video.play();
    stream = got;
    $('#live').textContent = 'Stop camera';
    say('Live view. The shutter saves the frame.');
    live();
  } catch {
    say('No camera, or permission was refused.');
  }
});

$('#shutter').addEventListener('click', () => {
  say('Writing to card…');
  setTimeout(() => {
    const full = document.createElement('canvas');
    if (!shoot(FULL, full)) return say('Nothing to photograph yet.');
    lcd.classList.remove('flash'); void lcd.offsetWidth; lcd.classList.add('flash');
    full.toBlob((blob) => {
      if (!blob) return say('The photo could not be saved.');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `wrong-bits-${Date.now().toString(36)}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      say(`Saved ${a.download}, ${full.width} × ${full.height}`);
    }, 'image/png');
  }, 30);
});

source = drawScene();
sync();
