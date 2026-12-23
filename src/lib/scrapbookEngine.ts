import { ScrapbookItem, ScrapbookRatio, ScrapbookState } from './types';

export const SCRAPBOOK_PAPERS: Array<{ id: string; name: string; color: string }> = [
  { id: 'fawn', name: 'Fawn', color: '#a16a43' },
  { id: 'dots-white', name: 'White polka', color: '#f6f5ef' },
  { id: 'dots-black', name: 'Black polka', color: '#151515' },
  { id: 'dots-brown', name: 'Blue polka', color: '#9d593b' },
  { id: 'red-stripes', name: 'Red stripes', color: '#a7353a' },
  { id: 'denim', name: 'Dark denim', color: '#182536' },
];

export const SCRAPBOOK_SIZES: Record<Exclude<ScrapbookRatio, 'strip'>, [number, number]> = {
  square: [1080, 1080],
  portrait: [1080, 1350],
  story: [1080, 1920],
};

export const MIN_STICKER_SCALE = 0.04;

const GEM_ATLAS: Record<string, [number, number, number, number]> = {
  'gem-green-drop': [270, 23, 113, 144],
  'gem-violet-drop': [51, 160, 127, 172],
  'gem-pink-star': [401, 115, 153, 154],
  'gem-cyan-emerald': [584, 148, 205, 234],
  'gem-ruby-heart': [208, 242, 241, 222],
  'gem-blue-flower': [920, 127, 139, 139],
  'gem-gold-flower': [402, 411, 163, 159],
  'gem-clear-oval': [207, 475, 104, 115],
  'gem-pink-square': [604, 468, 155, 158],
  'gem-green-teardrop': [315, 550, 114, 162],
  'gem-magenta-star': [98, 593, 176, 179],
  'gem-pink-heart': [513, 647, 161, 161],
  'gem-red-heart': [776, 598, 118, 118],
  'gem-blue-square': [68, 789, 144, 148],
  'gem-clear-round': [300, 750, 104, 103],
  'gem-gold-round': [435, 810, 146, 150],
  'gem-silver-flower': [774, 732, 207, 202],
  'gem-gold-star': [672, 1067, 192, 194],
  'gem-emerald-oval': [77, 998, 159, 205],
  'gem-blush-heart': [229, 912, 162, 157],
  'gem-purple-oval': [879, 1203, 148, 151],
  'gem-red-square': [469, 1050, 135, 135],
  'gem-magenta-square': [875, 961, 149, 145],
  'gem-pink-flower': [116, 1595, 159, 147],
  'gem-pink-dot': [512, 322, 72, 70],
  'gem-yellow-dot': [756, 378, 63, 63],
  'gem-teal-dot': [730, 35, 58, 62],
  'gem-red-dot': [232, 160, 49, 50],
  'gem-magenta-dot': [598, 401, 57, 55],
  'gem-pink-accent': [431, 714, 60, 57],
};

export interface StickerPackDef {
  id: string;
  label: string;
  items: Array<{ id: string; name: string }>;
}

export const STICKER_PACKS: StickerPackDef[] = [
  {
    id: 'pearls',
    label: 'Pearls',
    items: [
      { id: 'pearl-single', name: 'Single pearl' },
      { id: 'pearl-cluster', name: 'Pearl cluster' },
      { id: 'pearl-heart', name: 'Pearl heart' },
      { id: 'pearl-bow', name: 'Pearl bow' },
    ],
  },
  {
    id: 'chrome',
    label: 'Chrome',
    items: [
      { id: 'chrome-heart', name: 'Chrome heart' },
      { id: 'chrome-star', name: 'Chrome star' },
      { id: 'chrome-bow', name: 'Chrome bow' },
      { id: 'chrome-butterfly', name: 'Chrome butterfly' },
    ],
  },
  {
    id: 'bedazzle',
    label: 'Bedazzle',
    items: Object.keys(GEM_ATLAS).map((id) => ({
      id,
      name: id.slice(4).replaceAll('-', ' '),
    })),
  },
];

const paperCache = new Map<string, HTMLImageElement>();
const paperPromises = new Map<string, Promise<HTMLImageElement | null>>();
const customPaperCache = new Map<string, HTMLImageElement>();
const stickerCache = new Map<string, HTMLImageElement | HTMLCanvasElement>();
const stickerThumbCache = new Map<string, string>();
let atlasPromise: Promise<HTMLImageElement> | null = null;

export function loadPaperAsset(id: string, customUrl?: string | null): Promise<HTMLImageElement | null> {
  if (id === 'custom' && customUrl) {
    if (customPaperCache.has(customUrl)) return Promise.resolve(customPaperCache.get(customUrl)!);
    return new Promise((resolve) => {
      const im = new Image();
      im.onload = () => {
        customPaperCache.set(customUrl, im);
        resolve(im);
      };
      im.onerror = () => resolve(null);
      im.src = customUrl;
    });
  }
  if (paperCache.has(id)) return Promise.resolve(paperCache.get(id)!);
  if (paperPromises.has(id)) return paperPromises.get(id)!;
  if (!SCRAPBOOK_PAPERS.some((p) => p.id === id)) return Promise.resolve(null);

  const p = new Promise<HTMLImageElement | null>((resolve) => {
    const im = new Image();
    im.onload = () => {
      paperCache.set(id, im);
      resolve(im);
    };
    im.onerror = () => {
      paperPromises.delete(id);
      resolve(null);
    };
    im.src = `/assets/papers/${id}.jpg`;
  });
  paperPromises.set(id, p);
  return p;
}

function loadGemAtlas(): Promise<HTMLImageElement> {
  if (atlasPromise) return atlasPromise;
  atlasPromise = new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (e) => {
      atlasPromise = null;
      reject(e);
    };
    img.src = '/assets/stickers/bedazzle-reference.webp';
  });
  return atlasPromise;
}

function isolateGemSprite(img: HTMLImageElement, rect: [number, number, number, number]): HTMLCanvasElement {
  const [sx, sy, w, h] = rect;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const q = c.getContext('2d');
  if (!q) return c;
  q.drawImage(img, sx, sy, w, h, 0, 0, w, h);
  const d = q.getImageData(0, 0, w, h);
  const v = d.data;
  const seen = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let tail = 0;
  let head = 0;

  const push = (i: number) => {
    if (seen[i]) return;
    seen[i] = 1;
    const a = i * 4;
    const r = v[a];
    const g = v[a + 1];
    const b = v[a + 2];
    if (Math.min(r, g, b) < 218 || Math.max(r, g, b) - Math.min(r, g, b) > 22) return;
    queue[tail++] = i;
    v[a + 3] = 0;
  };

  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + w - 1);
  }

  while (head < tail) {
    const i = queue[head++];
    const x = i % w;
    const y = Math.floor(i / w);
    if (x) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (y) push(i - w);
    if (y < h - 1) push(i + w);
  }

  // Keep largest connected foreground component
  const visited = new Uint8Array(w * h);
  let largest: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (visited[i] || !v[i * 4 + 3]) continue;
    let from = 0;
    let to = 0;
    queue[to++] = i;
    visited[i] = 1;
    while (from < to) {
      const j = queue[from++];
      const x = j % w;
      const y = Math.floor(j / w);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || xx >= w || yy < 0 || yy >= h) continue;
          const k = yy * w + xx;
          if (visited[k] || !v[k * 4 + 3]) continue;
          visited[k] = 1;
          queue[to++] = k;
        }
      }
    }
    if (to > largest.length) largest = Array.from(queue.subarray(0, to));
  }

  let l = w;
  let t = h;
  let r = -1;
  let b = -1;
  const keep = new Uint8Array(w * h);
  for (const i of largest) {
    keep[i] = 1;
    const x = i % w;
    const y = Math.floor(i / w);
    l = Math.min(l, x);
    r = Math.max(r, x);
    t = Math.min(t, y);
    b = Math.max(b, y);
  }
  for (let i = 0; i < w * h; i++) {
    if (!keep[i]) v[i * 4 + 3] = 0;
  }
  q.putImageData(d, 0, 0);

  if (r < l || b < t) return c;
  const tw = r - l + 1;
  const th = b - t + 1;
  const trimmed = document.createElement('canvas');
  trimmed.width = tw;
  trimmed.height = th;
  const tq = trimmed.getContext('2d');
  if (tq) tq.drawImage(c, l, t, tw, th, 0, 0, tw, th);
  return trimmed;
}

export async function loadStickerAsset(id: string): Promise<HTMLImageElement | HTMLCanvasElement | null> {
  if (stickerCache.has(id)) return stickerCache.get(id)!;
  if (GEM_ATLAS[id]) {
    try {
      const atlas = await loadGemAtlas();
      const sprite = isolateGemSprite(atlas, GEM_ATLAS[id]);
      stickerCache.set(id, sprite);
      return sprite;
    } catch {
      return null;
    }
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      stickerCache.set(id, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = `/assets/stickers/${id}.png`;
  });
}

export async function getStickerThumbnailUrl(id: string): Promise<string> {
  if (stickerThumbCache.has(id)) return stickerThumbCache.get(id)!;
  if (!GEM_ATLAS[id]) return `/assets/stickers/${id}.png`;
  const sprite = await loadStickerAsset(id);
  if (sprite instanceof HTMLCanvasElement) {
    const url = sprite.toDataURL('image/png');
    stickerThumbCache.set(id, url);
    return url;
  }
  return '';
}

export function createInitialScrapbook(stripCanvas: HTMLCanvasElement, photoCount: number): ScrapbookState {
  const ratio: ScrapbookRatio = 'portrait';
  const printItem: ScrapbookItem = {
    id: 'print-0',
    kind: 'print',
    index: -1,
    x: 0.5,
    y: 0.5,
    scale: stripCanvas.width / stripCanvas.height > 0.5 ? 0.72 : 0.78,
    angle: 0,
  };
  void photoCount;
  return {
    ratio,
    paper: 'fawn',
    customPaperUrl: null,
    arrangement: 'strip',
    border: 'none',
    ink: '#fff8e8',
    packs: [],
    items: [printItem],
    selected: null,
  };
}

export function makePrintsForArrangement(
  ratio: ScrapbookRatio,
  arrangement: 'strip' | 'split',
  photoCount: number
): ScrapbookItem[] {
  if (ratio === 'strip') return [];
  if (arrangement === 'strip') {
    return [{ id: 'print-0', kind: 'print', index: -1, x: 0.5, y: 0.5, scale: 0.76, angle: 0 }];
  }
  const n = Math.max(1, photoCount);
  const rows = Math.ceil(n / 2);
  return Array.from({ length: n }, (_, i) => ({
    id: `print-${i}`,
    kind: 'print',
    index: i,
    x: i % 2 ? 0.72 : 0.28,
    y: (Math.floor(i / 2) + 0.5) / rows,
    scale: Math.min(0.4, 0.82 / rows),
    angle: i % 2 ? 6 : -6,
  }));
}

export function getScrapbookDimensions(
  state: ScrapbookState,
  stripCanvas: HTMLCanvasElement
): [number, number] {
  if (state.ratio === 'strip') return [stripCanvas.width, stripCanvas.height];
  return SCRAPBOOK_SIZES[state.ratio];
}

export function measureItemBox(
  item: ScrapbookItem,
  stripCanvas: HTMLCanvasElement,
  photoCanvases: HTMLCanvasElement[],
  canvasW: number,
  canvasH: number
): [number, number] {
  if (item.kind === 'print') {
    const isFull = item.index === undefined || item.index < 0;
    const src = isFull ? stripCanvas : photoCanvases[item.index!] || stripCanvas;
    const s = isFull
      ? Math.min((canvasW * 0.92) / src.width, canvasH / src.height) * item.scale
      : Math.min(canvasW / src.width, canvasH / src.height) * item.scale;
    return [src.width * s, src.height * s];
  }
  if (item.kind === 'text') {
    const text = item.text || 'Note';
    const fontSize = canvasW * item.scale;
    return [Math.min(canvasW * 0.9, Math.max(canvasW * 0.14, text.length * fontSize * 0.58)), fontSize * 1.45];
  }
  const asset = item.type ? stickerCache.get(item.type) : null;
  if (asset) {
    const iw = asset instanceof HTMLImageElement ? asset.naturalWidth || asset.width : asset.width;
    const ih = asset instanceof HTMLImageElement ? asset.naturalHeight || asset.height : asset.height;
    const scale = (canvasW * item.scale) / Math.max(1, Math.max(iw, ih));
    return [iw * scale, ih * scale];
  }
  return [canvasW * item.scale, canvasW * item.scale];
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
}

export async function preloadScrapbookAssets(state: ScrapbookState) {
  const tasks: Promise<unknown>[] = [loadPaperAsset(state.paper, state.customPaperUrl)];
  for (const item of state.items) {
    if (item.kind === 'sticker' && item.type) {
      tasks.push(loadStickerAsset(item.type));
    }
  }
  await Promise.all(tasks);
}

export function drawScrapbookCanvas(
  canvas: HTMLCanvasElement,
  state: ScrapbookState,
  stripCanvas: HTMLCanvasElement,
  photoCanvases: HTMLCanvasElement[],
  showSelection = false
) {
  const [w, h] = getScrapbookDimensions(state, stripCanvas);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, w, h);

  if (state.ratio === 'strip') {
    // Original strip keeps exact photo geometry
    ctx.drawImage(stripCanvas, 0, 0, w, h);
  } else {
    const paperImg =
      state.paper === 'custom' && state.customPaperUrl
        ? customPaperCache.get(state.customPaperUrl)
        : paperCache.get(state.paper);
    if (paperImg) {
      drawCover(ctx, paperImg, 0, 0, w, h);
    } else {
      ctx.fillStyle = SCRAPBOOK_PAPERS.find((p) => p.id === state.paper)?.color || '#a16a43';
      ctx.fillRect(0, 0, w, h);
    }
  }

  for (const item of state.items) {
    const [bw, bh] = measureItemBox(item, stripCanvas, photoCanvases, w, h);
    const cx = item.x * w;
    const cy = item.y * h;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(((item.angle || 0) * Math.PI) / 180);

    if (item.kind === 'print') {
      const isFull = item.index === undefined || item.index < 0;
      const src = isFull ? stripCanvas : photoCanvases[item.index!] || stripCanvas;
      ctx.shadowColor = 'rgba(0,0,0,0.34)';
      ctx.shadowBlur = 26;
      ctx.shadowOffsetX = 4;
      ctx.shadowOffsetY = 12;

      if (state.border === 'polaroid') {
        const pad = Math.max(12, Math.round(bw * 0.05));
        const bottom = pad * 2.5;
        ctx.fillStyle = '#fffdf7';
        ctx.fillRect(-bw / 2 - pad, -bh / 2 - pad, bw + pad * 2, bh + pad + bottom);
        ctx.shadowColor = 'transparent';
        ctx.drawImage(src, -bw / 2, -bh / 2, bw, bh);
      } else if (state.border === 'thin') {
        const pad = Math.max(6, Math.round(bw * 0.02));
        ctx.fillStyle = '#fffdf7';
        ctx.fillRect(-bw / 2 - pad, -bh / 2 - pad, bw + pad * 2, bh + pad * 2);
        ctx.shadowColor = 'transparent';
        ctx.drawImage(src, -bw / 2, -bh / 2, bw, bh);
      } else {
        ctx.drawImage(src, -bw / 2, -bh / 2, bw, bh);
      }
    } else if (item.kind === 'sticker' && item.type) {
      const sprite = stickerCache.get(item.type);
      if (sprite) {
        ctx.shadowColor = 'rgba(0,0,0,0.28)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 5;
        ctx.drawImage(sprite, -bw / 2, -bh / 2, bw, bh);
      }
    } else if (item.kind === 'text') {
      const fontSize = Math.round(w * item.scale);
      const fontFamily =
        item.font === 'serif'
          ? 'Georgia, "Times New Roman", serif'
          : item.font === 'mono'
            ? 'ui-monospace, SFMono-Regular, Menlo, monospace'
            : '"Plus Jakarta Sans", -apple-system, sans-serif';
      ctx.font = `700 ${fontSize}px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = item.color || state.ink;
      ctx.shadowColor = 'rgba(0,0,0,0.3)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
      ctx.fillText(item.text || '', 0, 0);
    }

    if (showSelection && state.selected === item.id) {
      ctx.shadowColor = 'transparent';
      const pad = Math.max(12, w * 0.018);
      const hw = Math.max(bw, w * 0.08) / 2 + pad;
      const hh = Math.max(bh, w * 0.08) / 2 + pad;
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = Math.max(3, w * 0.004);
      ctx.setLineDash([12, 8]);
      ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);
      ctx.setLineDash([]);
    }

    ctx.restore();
  }
}

export function hitTestScrapbookItem(
  state: ScrapbookState,
  stripCanvas: HTMLCanvasElement,
  photoCanvases: HTMLCanvasElement[],
  nx: number,
  ny: number
): ScrapbookItem | null {
  const [w, h] = getScrapbookDimensions(state, stripCanvas);
  const px = nx * w;
  const py = ny * h;
  // Minimum mobile-friendly hitbox in canvas pixels (~10% width)
  const minHit = w * 0.1;

  for (let i = state.items.length - 1; i >= 0; i--) {
    const item = state.items[i];
    const [bw, bh] = measureItemBox(item, stripCanvas, photoCanvases, w, h);
    const hw = Math.max(bw, minHit) / 2 + 12;
    const hh = Math.max(bh, minHit) / 2 + 12;
    const dx = px - item.x * w;
    const dy = py - item.y * h;
    const rad = (-(item.angle || 0) * Math.PI) / 180;
    const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
    if (Math.abs(lx) <= hw && Math.abs(ly) <= hh) return item;
  }
  return null;
}

export function scatterStickersAround(packIds: string[], existing: ScrapbookItem[]): ScrapbookItem[] {
  const nonStickers = existing.filter((i) => i.kind !== 'sticker');
  const activePacks = STICKER_PACKS.filter((p) => packIds.includes(p.id));
  if (activePacks.length === 0) return nonStickers;

  const placed: Array<{ x: number; y: number; r: number }> = [];
  const added: ScrapbookItem[] = [];
  const now = Date.now();

  const overlaps = (x: number, y: number, r: number) =>
    placed.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + r + 0.015);

  const pickSpot = (radius: number): [number, number] => {
    for (let attempt = 0; attempt < 90; attempt++) {
      // Favor margins around the central print strip, avoiding the center portrait area
      const region = Math.random();
      let x: number;
      let y: number;
      if (region < 0.36) {
        x = 0.07 + Math.random() * 0.16;
        y = 0.08 + Math.random() * 0.84;
      } else if (region < 0.72) {
        x = 0.77 + Math.random() * 0.16;
        y = 0.08 + Math.random() * 0.84;
      } else if (region < 0.86) {
        x = 0.14 + Math.random() * 0.72;
        y = 0.06 + Math.random() * 0.1;
      } else {
        x = 0.14 + Math.random() * 0.72;
        y = 0.84 + Math.random() * 0.1;
      }
      if (!overlaps(x, y, radius)) return [x, y];
    }
    return [
      Math.random() < 0.5 ? 0.08 + Math.random() * 0.16 : 0.76 + Math.random() * 0.16,
      0.08 + Math.random() * 0.84,
    ];
  };

  for (const pack of activePacks) {
    const count = pack.id === 'bedazzle' ? 14 : 6;
    for (let i = 0; i < count; i++) {
      const def = pack.items[Math.floor(Math.random() * pack.items.length)];
      const scale = Math.max(
        MIN_STICKER_SCALE,
        pack.id === 'bedazzle' ? 0.055 + Math.random() * 0.055 : 0.085 + Math.random() * 0.045
      );
      const radius = scale * 0.52;
      const [x, y] = pickSpot(radius);
      placed.push({ x, y, r: radius });
      added.push({
        id: `st-${pack.id}-${now}-${i}`,
        kind: 'sticker',
        pack: pack.id,
        type: def.id,
        x,
        y,
        scale,
        baseScale: scale,
        angle: Math.round((Math.random() - 0.5) * 48),
      });
    }
  }

  return [...nonStickers, ...added];
}

