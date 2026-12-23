import { FilterPreset } from './types';

function buildLut(curve: Array<[number, number]>): Float32Array {
  const result = new Float32Array(256);
  let j = 0;
  for (let i = 0; i < 256; i++) {
    while (j < curve.length - 2 && i > curve[j + 1][0]) j++;
    const [x1, y1] = curve[j];
    const [x2, y2] = curve[j + 1];
    result[i] = y1 + ((i - x1) * (y2 - y1)) / (x2 - x1 || 1);
  }
  return result;
}

const RAW_PRESETS: Array<Omit<FilterPreset, 'lut'>> = [
  {
    name: 'Original',
    desc: 'Unaltered color',
    sat: 1,
    curve: [[0, 0], [255, 255]],
    shadow: [0, 0, 0],
    light: [0, 0, 0],
    grain: 0,
    vignette: 0,
  },
  {
    name: 'Sepia Booth',
    desc: 'Warm monochrome · analog glow',
    sat: 0,
    curve: [[0, 5], [32, 16], [85, 66], [145, 151], [210, 224], [255, 249]],
    shadow: [3, 1, -2],
    light: [5, 3, -5],
    grain: 12,
    vignette: 0.34,
  },
  {
    name: 'Darkroom',
    desc: 'Deep black-and-white',
    sat: 0,
    curve: [[0, 3], [32, 12], [85, 57], [145, 145], [210, 226], [255, 250]],
    shadow: [0, 0, 0],
    light: [0, 0, 0],
    grain: 9,
    vignette: 0.29,
  },
  {
    name: 'Silver',
    desc: 'Cool-toned monochrome',
    sat: 0.035,
    curve: [[0, 13], [40, 32], [90, 82], [155, 160], [220, 225], [255, 246]],
    shadow: [-6, 0, 6],
    light: [-4, 0, 4],
    grain: 7,
    vignette: 0.12,
  },
  {
    name: 'Soft Film',
    desc: 'Faded warm highlights',
    sat: 0.085,
    curve: [[0, 24], [45, 46], [100, 101], [160, 165], [220, 222], [255, 239]],
    shadow: [8, 2, -5],
    light: [8, 5, -6],
    grain: 8,
    vignette: 0.16,
  },
  {
    name: 'Vintage Color',
    desc: 'Muted analog colors',
    sat: 0.64,
    curve: [[0, 13], [35, 25], [90, 82], [155, 160], [220, 225], [255, 244]],
    shadow: [5, 2, -4],
    light: [8, 3, -7],
    grain: 7,
    vignette: 0.16,
  },
  {
    name: 'Flash Film',
    desc: 'Punchy editorial flash',
    sat: 0.78,
    curve: [[0, 5], [35, 17], [90, 79], [155, 170], [220, 237], [255, 253]],
    shadow: [0, 1, 3],
    light: [3, 2, 0],
    grain: 6,
    vignette: 0.19,
  },
];

export const FILTER_PRESETS: FilterPreset[] = RAW_PRESETS.map((p) => ({
  ...p,
  lut: buildLut(p.curve),
}));

const ENHANCE_LUT = buildLut([
  [0, 0],
  [26, 29],
  [64, 70],
  [110, 117],
  [165, 170],
  [215, 217],
  [255, 255],
]);

function noiseAt(x: number, y: number, seed: number): number {
  let n = Math.imul(x + seed * 101, 374761393) ^ Math.imul(y + seed * 59, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return (((n ^ (n >>> 16)) >>> 0) / 4294967295) * 2 - 1;
}

const SEPIA_PRESET = {
  contrast: 116,
  brightness: 100,
  gamma: 1.12,
  curve: 39,
  soft: 25,
  softRadius: 0.15,
  glow: 19,
  glowRadius: 0.55,
  grain: 4.5,
  dust: 35,
  patches: 4,
  lines: 8,
  edge: 0.6,
  vignette: 24,
  shadow: '#1a120d',
  highlight: '#f6ead3',
};

const SOFT_GLOW_PRESET = {
  gamma: 1.18,
  soft: 25,
  softRadius: 0.4,
  glow: 32,
  glowRadius: 0.8,
  edge: 0.6,
};

function opticalLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  radius: number,
  alpha: number,
  mode: GlobalCompositeOperation = 'source-over',
  edge = false
) {
  if (!radius || !alpha) return;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d');
  if (!x) return;
  // Use canvas blur safely (Safari 18+ supports ctx.filter; older iOS Safari silently ignores it without crashing)
  x.filter = `blur(${radius}px)`;
  x.drawImage(ctx.canvas, 0, 0);
  x.filter = 'none';
  if (edge) {
    x.globalCompositeOperation = 'destination-out';
    const g = x.createRadialGradient(
      w / 2,
      h / 2,
      Math.min(w, h) * 0.32,
      w / 2,
      h / 2,
      Math.max(w, h) * 0.62
    );
    g.addColorStop(0, '#000');
    g.addColorStop(1, '#0000');
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = mode;
  ctx.drawImage(c, 0, 0);
  ctx.restore();
}

function applySepiaBooth(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const p = SEPIA_PRESET;
  const source = document.createElement('canvas');
  source.width = w;
  source.height = h;
  const sctx = source.getContext('2d');
  if (!sctx) return;
  sctx.drawImage(ctx.canvas, 0, 0);

  ctx.save();
  ctx.clearRect(0, 0, w, h);
  ctx.filter = `contrast(${p.contrast}%) brightness(${p.brightness}%)`;
  ctx.drawImage(source, 0, 0);
  ctx.filter = 'none';

  opticalLayer(ctx, w, h, p.softRadius ? Math.max(2, (w * p.softRadius) / 100) : 0, p.soft / 100);

  const hexToRgb = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const lo = hexToRgb(p.shadow);
  const hi = hexToRgb(p.highlight);
  const smooth = (x: number) => x * x * (3 - 2 * x);

  let d = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < d.data.length; i += 4) {
    let l = smooth(Math.pow((0.299 * d.data[i] + 0.587 * d.data[i + 1] + 0.114 * d.data[i + 2]) / 255, p.gamma));
    l = 0.03 + 0.95 * (l * (1 - p.curve / 100) + (smooth(l) * p.curve) / 100);
    for (let j = 0; j < 3; j++) d.data[i + j] = lo[j] + (hi[j] - lo[j]) * l;
  }
  ctx.putImageData(d, 0, 0);

  opticalLayer(ctx, w, h, (w * p.glowRadius) / 100, p.glow / 100, 'screen');

  let randomState = 1729;
  const rand = () => (((randomState = (Math.imul(randomState, 1664525) + 1013904223) | 0) >>> 0) / 4294967296);

  d = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < d.data.length; i += 4) {
    const n = (rand() - 0.5) * 255 * (p.grain / 100);
    for (let j = 0; j < 3; j++) d.data[i + j] += n;
  }
  ctx.putImageData(d, 0, 0);

  for (let i = 0; i < p.dust; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 0.6 + rand() * 2.4;
    ctx.fillStyle = rand() > 0.45 ? 'rgba(240,232,214,.10)' : 'rgba(40,30,22,.075)';
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.5 + rand() * 0.8), rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < p.patches; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = w * (0.04 + rand() * 0.08);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(226,214,192,.05)');
    g.addColorStop(1, 'rgba(226,214,192,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < p.lines; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(238,228,208,.035)' : 'rgba(36,28,22,.035)';
    ctx.fillRect(0, rand() * h, w, 1 + rand() * 1.5);
  }

  opticalLayer(ctx, w, h, p.edge ? Math.max(3, (w * p.edge) / 100) : 0, 1, 'source-over', true);

  const g = ctx.createRadialGradient(
    w / 2,
    h / 2,
    Math.min(w, h) * 0.35,
    w / 2,
    h / 2,
    Math.max(w, h) * 0.75
  );
  g.addColorStop(0, 'rgba(30,20,14,0)');
  g.addColorStop(1, `rgba(30,20,14,${p.vignette / 100})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function applySoftGlowBefore(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const p = SOFT_GLOW_PRESET;
  opticalLayer(ctx, w, h, p.softRadius ? Math.max(2, (w * p.softRadius) / 100) : 0, p.soft / 100);
  const im = ctx.getImageData(0, 0, w, h);
  const a = im.data;
  for (let i = 0; i < a.length; i += 4) {
    const l = 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2];
    if (!l) continue;
    const scale = Math.pow(l / 255, p.gamma - 1);
    a[i] *= scale;
    a[i + 1] *= scale;
    a[i + 2] *= scale;
  }
  ctx.putImageData(im, 0, 0);
}

function applySoftGlowAfter(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const p = SOFT_GLOW_PRESET;
  opticalLayer(ctx, w, h, (w * p.glowRadius) / 100, p.glow / 100, 'screen');
  opticalLayer(ctx, w, h, p.edge ? Math.max(3, (w * p.edge) / 100) : 0, 1, 'source-over', true);
}

function applyEnhance(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const im = ctx.getImageData(0, 0, w, h);
  const a = im.data;
  for (let i = 0; i < a.length; i += 4) {
    const r = a[i];
    const g = a[i + 1];
    const b = a[i + 2];
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const idx = Math.max(0, Math.min(255, Math.round(l)));
    const target = ENHANCE_LUT[idx] + (l - idx);
    const delta = target - l;
    a[i] = r + delta;
    a[i + 1] = g + delta;
    a[i + 2] = b + delta;
  }
  ctx.putImageData(im, 0, 0);
}

export function processPhotoFilter(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  filterIndex: number,
  enhance = false,
  seed = 1,
  softGlow = false
) {
  if (filterIndex === 0 && !enhance && !softGlow) return;
  if (enhance) applyEnhance(ctx, w, h);
  if (filterIndex === 1) {
    applySepiaBooth(ctx, w, h);
    return;
  }
  if (softGlow) applySoftGlowBefore(ctx, w, h);
  if (filterIndex === 0) {
    if (softGlow) applySoftGlowAfter(ctx, w, h);
    return;
  }

  const p = FILTER_PRESETS[filterIndex] || FILTER_PRESETS[0];
  const im = ctx.getImageData(0, 0, w, h);
  const a = im.data;
  const grain = softGlow ? 0 : p.grain;
  const shade = p.vignette;
  const grainScale = 540 / Math.max(w, h);
  const invW = 2 / Math.max(1, w - 1);
  const invH = 2 / Math.max(1, h - 1);

  let k = 0;
  for (let y = 0; y < h; y++) {
    const ny = y * invH - 1;
    const gy = Math.floor(y * grainScale);
    for (let x = 0; x < w; x++, k += 4) {
      const r = a[k];
      const g = a[k + 1];
      const b = a[k + 2];
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const L = Math.max(0, Math.min(255, Math.round(l)));
      const t = L / 255;
      const mapped = p.lut[L] + (l - L);
      const nx = x * invW - 1;
      const edge = Math.max(0, (nx * nx + ny * ny - 0.18) / 1.82);
      const v = 1 - shade * edge * edge;
      const n = grain ? noiseAt(Math.floor(x * grainScale), gy, seed) * grain * (0.42 + 0.58 * (1 - Math.abs(2 * t - 1))) : 0;
      const base = mapped * v + n;
      a[k] = base + (r - l) * p.sat + p.shadow[0] * (1 - t) + p.light[0] * t;
      a[k + 1] = base + (g - l) * p.sat + p.shadow[1] * (1 - t) + p.light[1] * t;
      a[k + 2] = base + (b - l) * p.sat + p.shadow[2] * (1 - t) + p.light[2] * t;
    }
  }
  ctx.putImageData(im, 0, 0);
  if (softGlow) applySoftGlowAfter(ctx, w, h);
}

export function applyPhotoFinish(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  grunge = 0,
  vignette = 0,
  seed = 1
) {
  const g = Math.max(0, Math.min(1, grunge / 100));
  const v = Math.max(0, Math.min(1, vignette / 100));
  if (!g && !v) return;

  const frame = ctx.getImageData(0, 0, w, h);
  const a = frame.data;
  const scale = 700 / Math.max(w, h);
  const invW = 2 / Math.max(1, w - 1);
  const invH = 2 / Math.max(1, h - 1);

  const scratches: Array<{ x: number; start: number; end: number; strength: number }> = [];
  if (g > 0.1) {
    for (let j = 0; j < 5; j++) {
      const x = (noiseAt(j, 31, seed) + 1) * 0.5 * w;
      const start = (noiseAt(j, 74, seed) + 1) * 0.25 * h;
      const length = (0.12 + (noiseAt(j, 98, seed) + 1) * 0.3) * h;
      scratches.push({ x, start, end: Math.min(h, start + length), strength: 8 + Math.abs(noiseAt(j, 34, seed)) * 18 });
    }
  }

  let k = 0;
  for (let y = 0; y < h; y++) {
    const ny = y * invH - 1;
    const gy = Math.floor(y * scale);
    for (let x = 0; x < w; x++, k += 4) {
      const nx = x * invW - 1;
      const dist = Math.sqrt(nx * nx + ny * ny);
      const edge = Math.max(0, Math.min(1, (dist - 0.4) / 1.014));
      const smooth = edge * edge * (3 - 2 * edge);
      const shade = 1 - v * 0.63 * smooth;
      let texture = 0;
      if (g) {
        const gx = Math.floor(x * scale);
        const t = noiseAt(gx, gy, seed + 71);
        const coarse = noiseAt(Math.floor(gx / 12), Math.floor(gy / 12), seed + 11);
        const dust = noiseAt(Math.floor(gx / 2), Math.floor(gy / 2), seed + 43);
        texture = g * (t * 19 + coarse * 5 + (dust > 0.992 ? 34 : dust < -0.996 ? -26 : 0));
        for (const sc of scratches) {
          if (y >= sc.start && y < sc.end && Math.abs(x - sc.x) < Math.max(0.55, w / 1350)) {
            texture += g * sc.strength;
            break;
          }
        }
      }
      a[k] = a[k] * shade + texture;
      a[k + 1] = a[k + 1] * shade + texture;
      a[k + 2] = a[k + 2] * shade + texture;
    }
  }
  ctx.putImageData(frame, 0, 0);
}
