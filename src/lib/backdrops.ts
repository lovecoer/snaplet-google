import { BackdropPreset } from './types';

export const BACKDROP_PALETTE: BackdropPreset[] = [
  { id: 'taupe', name: 'Warm taupe', rgb: null, swatch: '#9a897b' },
  { id: 'ivory', name: 'Oat ivory', rgb: [202, 190, 167], swatch: '#cabfa9' },
  { id: 'red', name: 'Vintage red', rgb: [150, 37, 46], swatch: '#96252e' },
  { id: 'rose', name: 'Dusty rose', rgb: [170, 108, 119], swatch: '#aa6c77' },
  { id: 'green', name: 'Forest green', rgb: [60, 96, 76], swatch: '#3c604c' },
  { id: 'blue', name: 'Midnight blue', rgb: [48, 71, 100], swatch: '#304764' },
  { id: 'charcoal', name: 'Charcoal', rgb: [67, 66, 66], swatch: '#434242' },
];

export function tintCurtainCanvas(ctx: CanvasRenderingContext2D, w: number, h: number, id: string) {
  const p = BACKDROP_PALETTE.find((item) => item.id === id);
  if (!p || !p.rgb) return;
  const im = ctx.getImageData(0, 0, w, h);
  const a = im.data;
  const scale = p.rgb.map((c) => 0.4 + (c * 0.65) / 255);
  for (let i = 0; i < a.length; i += 4) {
    const l = 0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2];
    const d = l - 137;
    a[i] = p.rgb[0] + d * scale[0];
    a[i + 1] = p.rgb[1] + d * scale[1];
    a[i + 2] = p.rgb[2] + d * scale[2];
  }
  ctx.putImageData(im, 0, 0);
}

let curtainImgPromise: Promise<HTMLImageElement> | null = null;
export function loadCurtainImage(): Promise<HTMLImageElement> {
  if (curtainImgPromise) return curtainImgPromise;
  curtainImgPromise = new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      curtainImgPromise = null;
      reject(new Error('Could not load curtain texture.'));
    };
    img.src = '/assets/backdrops/curtain.png';
  });
  return curtainImgPromise;
}
