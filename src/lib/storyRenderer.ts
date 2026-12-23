// 1080x1920 Story dispenser still and animated video renderer using the real Snaplet tray artwork.
const W = 1080;
const H = 1920;
const SLOT_Y = 319;
const LEDGE_Y = 1510;
const INNER_L = 293;
const INNER_R = 775;
const ANIMATION_MS = 1250;
const HOLD_MS = 3000;
const TOTAL_DURATION_MS = ANIMATION_MS + HOLD_MS;
const CENTER_X = (INNER_L + INNER_R) / 2;

let trayImg: HTMLImageElement | null = null;
let wordmarkImg: HTMLImageElement | null = null;
let loadPromise: Promise<HTMLImageElement> | null = null;

function loadStoryAssets(): Promise<HTMLImageElement> {
  if (trayImg) return Promise.resolve(trayImg);
  if (loadPromise) return loadPromise;
  loadPromise = new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => {
      const mark = new Image();
      mark.onload = () => {
        wordmarkImg = mark;
        trayImg = im;
        resolve(im);
      };
      mark.onerror = () => {
        trayImg = im;
        resolve(im);
      };
      mark.src = '/assets/images/story-wordmark.png';
    };
    im.onerror = () => {
      loadPromise = null;
      reject(new Error('Could not load Story dispenser artwork.'));
    };
    im.src = '/assets/images/story-dispenser.jpg';
  });
  return loadPromise;
}

interface MotionSeed {
  angle: number;
  drift: number;
}

function makeMotion(): MotionSeed {
  return {
    angle: (Math.random() < 0.5 ? -1 : 1) * (0.052 + Math.random() * 0.032),
    drift: 0.06 + Math.random() * 0.045,
  };
}

function computePose(strip: HTMLCanvasElement, elapsedMs: number, m: MotionSeed) {
  const wide = strip.width / strip.height > 0.5;
  const scale = Math.min((wide ? 408 : 310) / strip.width, 900 / strip.height);
  const w = strip.width * scale;
  const h = strip.height * scale;
  const angleFinal = m.angle * (wide ? 0.65 : 1);
  const dir = Math.sign(angleFinal) || 1;
  const extY = (a: number) => (Math.abs(Math.sin(a)) * w + Math.abs(Math.cos(a)) * h) / 2;
  const startY = SLOT_Y - h / 2 - 10;
  const finalY = LEDGE_Y + 4 - extY(angleFinal);
  const t = Math.max(0, Math.min(1, elapsedMs / ANIMATION_MS));

  let y = startY;
  let angle = 0;
  let dx = 0;

  if (t > 0.16 && t < 0.78) {
    const f = (t - 0.16) / 0.62;
    angle = angleFinal * (f - 0.42 * Math.sin(f * Math.PI * 2));
    y = startY + (finalY - startY) * Math.pow(f, 1.65);
    dx = dir * Math.min(32, m.drift * w) * f + dir * 7 * Math.sin(f * Math.PI);
  } else if (t >= 0.78) {
    const f = (t - 0.78) / 0.22;
    const bounce = Math.sin(Math.PI * f * 2) * (1 - f);
    angle = angleFinal * (1 + 0.25 * bounce);
    y = LEDGE_Y + 4 - extY(angle) - 10 * Math.max(0, bounce);
    dx = dir * Math.min(32, m.drift * w) * (1 + 0.12 * bounce);
  }

  const extent = (Math.abs(Math.cos(angle)) * w + Math.abs(Math.sin(angle)) * h) / 2;
  const x = Math.min(INNER_R - 8 - extent, Math.max(INNER_L + 8 + extent, CENTER_X + dx));

  return { x, y, w, h, angle };
}

function drawStoryFrame(
  ctx: CanvasRenderingContext2D,
  tray: HTMLImageElement,
  strip: HTMLCanvasElement,
  elapsedMs: number,
  motion: MotionSeed
) {
  ctx.clearRect(0, 0, W, H);
  // Draw photographic silver dispenser background
  const scale = Math.max(W / tray.naturalWidth, H / tray.naturalHeight);
  const dw = tray.naturalWidth * scale;
  const dh = tray.naturalHeight * scale;
  ctx.drawImage(tray, (W - dw) / 2, (H - dh) / 2, dw, dh);

  // Clip strip strictly inside the recessed chute so it emerges naturally from the slot
  const pose = computePose(strip, elapsedMs, motion);
  ctx.save();
  ctx.beginPath();
  ctx.rect(INNER_L - 8, SLOT_Y, INNER_R - INNER_L + 16, LEDGE_Y - SLOT_Y + 12);
  ctx.clip();

  ctx.translate(pose.x, pose.y);
  ctx.rotate(pose.angle);
  ctx.shadowColor = 'rgba(0,0,0,0.42)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetX = 4;
  ctx.shadowOffsetY = 12;
  ctx.drawImage(strip, -pose.w / 2, -pose.h / 2, pose.w, pose.h);
  ctx.restore();

  // Subtle top slot shadow lip
  const slotShadow = ctx.createLinearGradient(0, SLOT_Y, 0, SLOT_Y + 46);
  slotShadow.addColorStop(0, 'rgba(18,16,14,0.58)');
  slotShadow.addColorStop(1, 'rgba(18,16,14,0)');
  ctx.fillStyle = slotShadow;
  ctx.fillRect(INNER_L - 8, SLOT_Y, INNER_R - INNER_L + 16, 46);

  // Draw subtle engraved wordmark centered on lower bar if loaded
  if (wordmarkImg) {
    ctx.save();
    ctx.globalAlpha = 0.72;
    const mw = 230;
    const mh = mw * (wordmarkImg.naturalHeight / (wordmarkImg.naturalWidth || 1));
    ctx.drawImage(wordmarkImg, (W - mw) / 2, H - 155 - mh / 2, mw, mh);
    ctx.restore();
  }
}

export async function renderStoryStillBlob(stripCanvas: HTMLCanvasElement): Promise<Blob> {
  const tray = await loadStoryAssets();
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable.');
  drawStoryFrame(ctx, tray, stripCanvas, TOTAL_DURATION_MS, { angle: -0.052, drift: 0.07 });
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not encode Story photo.'))),
      'image/png'
    );
  });
}

export async function renderStoryStillPreviewUrl(stripCanvas: HTMLCanvasElement): Promise<string> {
  const tray = await loadStoryAssets();
  const canvas = document.createElement('canvas');
  canvas.width = 270;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.scale(0.25, 0.25);
  drawStoryFrame(ctx, tray, stripCanvas, TOTAL_DURATION_MS, { angle: -0.052, drift: 0.07 });
  return canvas.toDataURL('image/jpeg', 0.78);
}

function pickRecorderMime(): string {
  const candidates = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
  return candidates.find((c) => MediaRecorder.isTypeSupported(c)) || '';
}

export function renderStoryVideo(
  stripCanvas: HTMLCanvasElement,
  onProgress: (fraction: number) => void
): { promise: Promise<{ blob: Blob; ext: string }>; abort: () => void } {
  let aborted = false;
  let recorder: MediaRecorder | null = null;
  let rafId = 0;

  const abort = () => {
    aborted = true;
    cancelAnimationFrame(rafId);
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
  };

  const promise = (async () => {
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('Story video recording is not supported in this browser. Try Story photo instead.');
    }
    const tray = await loadStoryAssets();
    if (aborted) throw new Error('Cancelled');

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');

    const mime = pickRecorderMime();
    const ext = mime.includes('mp4') ? 'mp4' : 'webm';
    const stream = canvas.captureStream(30);
    const chunks: BlobPart[] = [];
    const options: MediaRecorderOptions = mime ? { mimeType: mime, videoBitsPerSecond: 6_500_000 } : {};
    recorder = new MediaRecorder(stream, options);

    const motion = makeMotion();
    const finished = new Promise<Blob>((resolve, reject) => {
      if (!recorder) {
        reject(new Error('Recorder unavailable.'));
        return;
      }
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onerror = () => reject(new Error('Video encoding failed.'));
      recorder.onstop = () => {
        if (aborted) {
          reject(new Error('Cancelled'));
          return;
        }
        resolve(new Blob(chunks, { type: mime || 'video/webm' }));
      };
    });

    drawStoryFrame(ctx, tray, stripCanvas, 0, motion);
    recorder.start();
    const start = performance.now();

    const step = (now: number) => {
      if (aborted) return;
      const elapsed = now - start;
      drawStoryFrame(ctx, tray, stripCanvas, elapsed, motion);
      onProgress(Math.min(1, elapsed / TOTAL_DURATION_MS));
      if (elapsed < TOTAL_DURATION_MS) {
        rafId = requestAnimationFrame(step);
      } else {
        onProgress(1);
        setTimeout(() => {
          if (recorder && recorder.state !== 'inactive') {
            recorder.stop();
          }
        }, 120);
      }
    };
    rafId = requestAnimationFrame(step);

    const blob = await finished;
    stream.getTracks().forEach((t) => t.stop());
    return { blob, ext };
  })();

  return { promise, abort };
}
