import { applyPhotoFinish, processPhotoFilter } from './filters';
import { computeStripGeometry, isDarkHex } from './layouts';
import { PhotoLayout } from './types';

let cachedLogoCanvas: HTMLCanvasElement | null = null;
let logoPromise: Promise<HTMLCanvasElement | null> | null = null;
let cachedLogoDataUrl: string | null = null;

export function loadSnapletLogo(): Promise<HTMLCanvasElement | null> {
  if (cachedLogoCanvas) return Promise.resolve(cachedLogoCanvas);
  if (logoPromise) return logoPromise;
  logoPromise = new Promise((resolve) => {
    const src = new Image();
    src.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = 625;
        c.height = 213;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(src, 272, 75, 625, 213, 0, 0, c.width, c.height);
        const d = ctx.getImageData(0, 0, c.width, c.height);
        for (let i = 0; i < d.data.length; i += 4) {
          const lum = 0.2126 * d.data[i] + 0.7152 * d.data[i + 1] + 0.0722 * d.data[i + 2];
          d.data[i] = 27;
          d.data[i + 1] = 24;
          d.data[i + 2] = 20;
          d.data[i + 3] = Math.round(d.data[i + 3] * Math.max(0, Math.min(1, (166 - lum) / 128)));
        }
        ctx.putImageData(d, 0, 0);
        cachedLogoCanvas = c;
        cachedLogoDataUrl = c.toDataURL('image/png');
        resolve(c);
      } catch {
        resolve(null);
      }
    };
    src.onerror = () => resolve(null);
    src.src = '/assets/images/booth.png';
  });
  return logoPromise;
}

export function getCachedLogoDataUrl(): string | null {
  return cachedLogoDataUrl;
}

export function getCachedLogoCanvas(): HTMLCanvasElement | null {
  return cachedLogoCanvas;
}

export function drawCoverCrop(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  mirror = false
) {
  const targetRatio = dw / dh;
  const sourceRatio = srcW / srcH;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  if (sourceRatio > targetRatio) {
    sw = srcH * targetRatio;
    sx = (srcW - sw) / 2;
  } else {
    sh = srcW / targetRatio;
    sy = (srcH - sh) / 2;
  }
  ctx.save();
  if (mirror) {
    ctx.translate(dx + dw, dy);
    ctx.scale(-1, 1);
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, dw, dh);
  } else {
    ctx.drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh);
  }
  ctx.restore();
}

// Tasteful abstract editorial sample frames for testing without granting camera permission.
const SAMPLE_PALETTES = [
  ['#c9a98e', '#7a5841', '#f3e7d3', '#3b2c23'],
  ['#9baaa6', '#465e5d', '#e8ede9', '#233131'],
  ['#d4b4a7', '#895957', '#f7ece6', '#3d2729'],
  ['#b7b5c9', '#5a5875', '#eeedf4', '#282738'],
  ['#c9b998', '#6e6143', '#f2ecdf', '#332d21'],
  ['#a8b6c7', '#445a75', '#ebf0f6', '#212e40'],
];

export function drawSampleFrame(ctx: CanvasRenderingContext2D, w: number, h: number, index: number) {
  const p = SAMPLE_PALETTES[index % SAMPLE_PALETTES.length];
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, p[2]);
  bg.addColorStop(0.55, p[0]);
  bg.addColorStop(1, p[1]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Soft studio spotlight halo
  const halo = ctx.createRadialGradient(w * (0.35 + (index % 3) * 0.14), h * 0.28, 0, w * 0.5, h * 0.45, Math.max(w, h) * 0.72);
  halo.addColorStop(0, 'rgba(255,250,240,0.48)');
  halo.addColorStop(1, 'rgba(255,250,240,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  // Minimal geometric still-life silhouette evoking a vintage curtain + portrait frame
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = p[3];
  for (let i = 0; i < 9; i++) {
    ctx.fillRect((i / 9) * w, 0, w / 18, h);
  }
  ctx.restore();

  ctx.save();
  const cx = w * (0.44 + (index % 2 === 0 ? 0.06 : -0.04));
  const cy = h * 0.5;
  ctx.fillStyle = p[3];
  ctx.globalAlpha = 0.72;
  ctx.beginPath();
  ctx.arc(cx, cy - h * 0.12, Math.min(w, h) * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, cy + h * 0.28, Math.min(w, h) * 0.34, Math.min(w, h) * 0.36, 0, Math.PI, Math.PI * 2);
  ctx.lineTo(cx + Math.min(w, h) * 0.34, h + 10);
  ctx.lineTo(cx - Math.min(w, h) * 0.34, h + 10);
  ctx.closePath();
  ctx.fill();

  // Subtle highlight rim
  ctx.globalAlpha = 0.28;
  ctx.strokeStyle = p[2];
  ctx.lineWidth = Math.max(2, w * 0.008);
  ctx.beginPath();
  ctx.arc(cx, cy - h * 0.12, Math.min(w, h) * 0.19, -Math.PI * 0.85, -Math.PI * 0.15);
  ctx.stroke();

  // Quiet studio frame stamp
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = p[2];
  ctx.font = `600 ${Math.round(Math.min(w, h) * 0.045)}px "DM Sans", sans-serif`;
  ctx.textAlign = 'right';
  ctx.fillText(`Sample 0${(index % 6) + 1}`, w - Math.round(w * 0.05), h - Math.round(h * 0.05));
  ctx.restore();
}

export function createSamplePhotoCanvas(width: number, height: number, index: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (ctx) drawSampleFrame(ctx, width, height, index);
  return c;
}

export function formatSessionDate(date: Date): string {
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export interface RenderStripParams {
  photos: HTMLCanvasElement[];
  layout: PhotoLayout;
  filterIndex: number;
  enhance: boolean;
  softGlow: boolean;
  grunge: number;
  vignette: number;
  paperColor: string;
  showLogo: boolean;
  showDate: boolean;
  date: Date;
  logoCanvas: HTMLCanvasElement | null;
}

export interface RenderedStripResult {
  canvas: HTMLCanvasElement;
  frames: Array<{ x: number; y: number; w: number; h: number }>;
  photoCanvases: HTMLCanvasElement[];
}

export function renderPhotoStrip(params: RenderStripParams): RenderedStripResult {
  const {
    photos,
    layout,
    filterIndex,
    enhance,
    softGlow,
    grunge,
    vignette,
    paperColor,
    showLogo,
    showDate,
    date,
    logoCanvas,
  } = params;

  const logoRatio = logoCanvas ? logoCanvas.height / logoCanvas.width : 213 / 625;
  const count = Math.max(1, photos.length || layout.count);
  const geom = computeStripGeometry(layout, count, {
    logo: showLogo,
    date: showDate,
    logoRatio,
  });

  const canvas = document.createElement('canvas');
  canvas.width = geom.width;
  canvas.height = geom.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { canvas, frames: geom.frames, photoCanvases: [] };

  // Paper base
  ctx.fillStyle = paperColor;
  ctx.fillRect(0, 0, geom.width, geom.height);

  // Subtle physical paper fiber texture
  ctx.save();
  ctx.globalAlpha = 0.024;
  ctx.fillStyle = isDarkHex(paperColor) ? '#fff5e0' : '#4a3d2d';
  for (let i = 0; i < 600; i++) {
    const px = ((i * 7919) % 1000) / 1000 * geom.width;
    const py = ((i * 4211) % 1000) / 1000 * geom.height;
    ctx.fillRect(px, py, 2, 1.5);
  }
  ctx.restore();

  const photoCanvases: HTMLCanvasElement[] = [];

  for (let i = 0; i < geom.frames.length; i++) {
    const f = geom.frames[i];
    const src = photos[i];
    const fc = document.createElement('canvas');
    fc.width = Math.round(f.w);
    fc.height = Math.round(f.h);
    const fctx = fc.getContext('2d');
    if (fctx) {
      if (src) {
        drawCoverCrop(fctx, src, src.width, src.height, 0, 0, fc.width, fc.height);
      } else {
        drawSampleFrame(fctx, fc.width, fc.height, i);
      }
      processPhotoFilter(fctx, fc.width, fc.height, filterIndex, enhance, i + 1, filterIndex !== 1 && softGlow);
      applyPhotoFinish(fctx, fc.width, fc.height, grunge, vignette, i + 1);
    }
    ctx.drawImage(fc, f.x, f.y, f.w, f.h);
    photoCanvases.push(fc);
  }

  const darkPaper = isDarkHex(paperColor);

  if (geom.logo && logoCanvas) {
    ctx.save();
    if (darkPaper) {
      ctx.filter = 'invert(1) brightness(1.08)';
    }
    ctx.drawImage(logoCanvas, geom.logo.x, geom.logo.y, geom.logo.w, geom.logo.h);
    ctx.restore();
  }

  if (geom.date) {
    ctx.save();
    ctx.fillStyle = darkPaper ? 'rgba(255, 248, 232, 0.78)' : 'rgba(36, 34, 30, 0.72)';
    ctx.font = `500 ${geom.date.size}px "DM Sans", -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatSessionDate(date), geom.date.x, geom.date.y);
    ctx.restore();
  }

  return { canvas, frames: geom.frames, photoCanvases };
}
