import { loadCurtainImage, tintCurtainCanvas } from './backdrops';
import { drawCoverCrop } from './stripRenderer';
import { BackgroundMode } from './types';

interface ConfidenceMask {
  width: number;
  height: number;
  getAsFloat32Array(): Float32Array;
  close?(): void;
}

interface SegmentResult {
  confidenceMasks?: ConfidenceMask[];
  close?(): void;
}

interface MediaPipeSegmenter {
  segmentForVideo(video: HTMLVideoElement, timestampMs: number): SegmentResult;
  close(): void;
}

const TASKS_VISION_ESM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs';
const TASKS_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm';

// Prefer multiclass segmenter (sharper hair/shoulder/clothes separation) with fallback to selfie_segmenter.
const MODEL_CANDIDATES: Array<{ url: string; isMulticlass: boolean }> = [
  {
    url: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite',
    isMulticlass: true,
  },
  {
    url: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
    isMulticlass: false,
  },
  {
    url: 'https://huggingface.co/spaces/Xenova/selfie_segmentation/resolve/main/selfie_segmenter.tflite',
    isMulticlass: false,
  },
];

let segmenterInstance: MediaPipeSegmenter | null = null;
let segmenterIsMulticlass = false;
let segmenterPromise: Promise<MediaPipeSegmenter> | null = null;

async function createSegmenter(vision: {
  FilesetResolver: { forVisionTasks(url: string): Promise<unknown> };
  ImageSegmenter: {
    createFromOptions(fileset: unknown, opts: Record<string, unknown>): Promise<MediaPipeSegmenter>;
  };
}): Promise<{ instance: MediaPipeSegmenter; isMulticlass: boolean }> {
  const fileset = await vision.FilesetResolver.forVisionTasks(TASKS_WASM_URL);
  let lastError: unknown = null;

  for (const candidate of MODEL_CANDIDATES) {
    for (const delegate of ['GPU', 'CPU'] as const) {
      try {
        const instance = await vision.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: candidate.url, delegate },
          runningMode: 'VIDEO',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        });
        return { instance, isMulticlass: candidate.isMulticlass };
      } catch (err) {
        lastError = err;
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Background removal model could not be loaded.');
}

export async function ensureSegmenter(): Promise<MediaPipeSegmenter> {
  if (segmenterInstance) return segmenterInstance;
  if (segmenterPromise) return segmenterPromise;

  segmenterPromise = (async () => {
    const vision = (await import(/* @vite-ignore */ TASKS_VISION_ESM)) as {
      FilesetResolver: { forVisionTasks(url: string): Promise<unknown> };
      ImageSegmenter: {
        createFromOptions(fileset: unknown, opts: Record<string, unknown>): Promise<MediaPipeSegmenter>;
      };
    };
    const { instance, isMulticlass } = await createSegmenter(vision);
    segmenterInstance = instance;
    segmenterIsMulticlass = isMulticlass;
    return instance;
  })();

  segmenterPromise.catch(() => {
    segmenterPromise = null;
  });

  return segmenterPromise;
}

// Smoothstep helper
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Average RGB color of the chosen background canvas for edge decontamination & light wrap
function sampleAverageRgb(canvas: HTMLCanvasElement): [number, number, number] {
  const ctx = canvas.getContext('2d');
  if (!ctx || !canvas.width || !canvas.height) return [36, 30, 26];
  const sw = Math.min(32, canvas.width);
  const sh = Math.min(32, canvas.height);
  const tmp = document.createElement('canvas');
  tmp.width = sw;
  tmp.height = sh;
  const tctx = tmp.getContext('2d');
  if (!tctx) return [36, 30, 26];
  tctx.drawImage(canvas, 0, 0, sw, sh);
  const d = tctx.getImageData(0, 0, sw, sh).data;
  let r = 0;
  let g = 0;
  let b = 0;
  const n = sw * sh;
  for (let i = 0; i < d.length; i += 4) {
    r += d[i];
    g += d[i + 1];
    b += d[i + 2];
  }
  return [r / n, g / n, b / n];
}

export class RealtimeBackdropCompositor {
  private fgCanvas = document.createElement('canvas');
  private bgCanvas = document.createElement('canvas');
  private maskCanvas = document.createElement('canvas');
  private blurMaskCanvas = document.createElement('canvas');
  private curtainCanvas = document.createElement('canvas');
  private cachedCurtainId: string | null = null;
  private cachedCurtainRgb: [number, number, number] = [68, 54, 46];
  private cachedUploadImg: HTMLImageElement | null = null;
  private cachedUploadRgb: [number, number, number] = [44, 38, 34];

  // Reusable typed arrays to avoid GC stutter on mobile Safari
  private rawProb: Float32Array | null = null;
  private smoothProb: Float32Array | null = null;
  private erodedProb: Float32Array | null = null;
  private maskImgData: ImageData | null = null;
  private lastW = 0;
  private lastH = 0;
  private lastTimestamp = -1;

  async prepareCurtain(curtainId: string): Promise<void> {
    if (this.cachedCurtainId === curtainId) return;
    const img = await loadCurtainImage();
    const w = 960;
    const h = Math.round((w * img.naturalHeight) / Math.max(1, img.naturalWidth));
    this.curtainCanvas.width = w;
    this.curtainCanvas.height = h;
    const ctx = this.curtainCanvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, w, h);
      tintCurtainCanvas(ctx, w, h, curtainId);
      this.cachedCurtainId = curtainId;
      this.cachedCurtainRgb = sampleAverageRgb(this.curtainCanvas);
    }
  }

  private ensureMaskBuffers(mw: number, mh: number) {
    if (this.lastW === mw && this.lastH === mh && this.rawProb && this.smoothProb && this.erodedProb) {
      return;
    }
    this.lastW = mw;
    this.lastH = mh;
    const count = mw * mh;
    this.rawProb = new Float32Array(count);
    this.smoothProb = new Float32Array(count);
    this.erodedProb = new Float32Array(count);
    this.maskCanvas.width = mw;
    this.maskCanvas.height = mh;
    this.blurMaskCanvas.width = mw;
    this.blurMaskCanvas.height = mh;
    this.maskImgData = null;
  }

  renderFrame(
    outCanvas: HTMLCanvasElement,
    video: HTMLVideoElement,
    segmenter: MediaPipeSegmenter,
    options: {
      mode: BackgroundMode;
      curtainId: string;
      uploadImage: HTMLImageElement | null;
      mirror: boolean;
      targetRatio: number;
    }
  ): boolean {
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return false;

    const now = performance.now();
    const ts = now <= this.lastTimestamp ? this.lastTimestamp + 1 : now;
    this.lastTimestamp = ts;

    let result: SegmentResult;
    try {
      result = segmenter.segmentForVideo(video, ts);
    } catch {
      return false;
    }

    const masks = result.confidenceMasks;
    if (!masks || masks.length === 0) {
      result.close?.();
      return false;
    }

    const first = masks[0];
    const mw = first.width;
    const mh = first.height;
    this.ensureMaskBuffers(mw, mh);
    const raw = this.rawProb!;
    const smooth = this.smoothProb!;
    const eroded = this.erodedProb!;

    // Multiclass model: index 0 is background, indices 1..5 are hair/skin/clothes/accessories.
    // Foreground confidence = 1 - P(background).
    if (segmenterIsMulticlass && masks.length > 1) {
      const bgArr = first.getAsFloat32Array();
      for (let i = 0; i < raw.length; i++) {
        raw[i] = Math.max(0, Math.min(1, 1 - bgArr[i]));
      }
    } else {
      const fgArr = first.getAsFloat32Array();
      raw.set(fgArr);
    }

    for (const m of masks) m.close?.();
    result.close?.();

    // 1. Adaptive temporal EMA smoothing (kills boiling/flicker without motion ghosting)
    for (let i = 0; i < raw.length; i++) {
      const diff = Math.abs(raw[i] - smooth[i]);
      const blend = diff > 0.28 ? 0.85 : diff > 0.12 ? 0.6 : 0.38;
      smooth[i] += (raw[i] - smooth[i]) * blend;
    }

    // 2. Subtle morphological choke (1px soft erosion) pulls edge inside bright room wall bleed
    for (let y = 0; y < mh; y++) {
      const row = y * mw;
      const yUp = y > 0 ? row - mw : row;
      const yDn = y < mh - 1 ? row + mw : row;
      for (let x = 0; x < mw; x++) {
        const xL = x > 0 ? x - 1 : x;
        const xR = x < mw - 1 ? x + 1 : x;
        const c = smooth[row + x];
        // Fast 4-neighbor minimum blend for clean hair preservation without chopping thin strands
        const nbMin = Math.min(
          smooth[yUp + x],
          smooth[yDn + x],
          smooth[row + xL],
          smooth[row + xR]
        );
        eroded[row + x] = c * 0.42 + nbMin * 0.58;
      }
    }

    // 3. Tighten alpha ramp (0.50 -> 0.86) to eliminate semi-transparent white wall halos
    const maskCtx = this.maskCanvas.getContext('2d');
    const blurMaskCtx = this.blurMaskCanvas.getContext('2d');
    if (!maskCtx || !blurMaskCtx) return false;
    if (!this.maskImgData) {
      this.maskImgData = maskCtx.createImageData(mw, mh);
    }
    const md = this.maskImgData.data;
    for (let i = 0; i < eroded.length; i++) {
      const a = Math.round(smoothstep(0.5, 0.86, eroded[i]) * 255);
      const k = i * 4;
      md[k] = 255;
      md[k + 1] = 255;
      md[k + 2] = 255;
      md[k + 3] = a;
    }
    maskCtx.putImageData(this.maskImgData, 0, 0);

    // Light optical feather on mask edges (keeps natural photographic transition)
    blurMaskCtx.save();
    blurMaskCtx.clearRect(0, 0, mw, mh);
    blurMaskCtx.filter = 'blur(0.9px)';
    blurMaskCtx.drawImage(this.maskCanvas, 0, 0);
    blurMaskCtx.filter = 'none';
    blurMaskCtx.restore();

    // Output resolution (crisp on mobile Safari while staying fast)
    const outW = 640;
    const outH = Math.round(outW / options.targetRatio);
    if (outCanvas.width !== outW || outCanvas.height !== outH) {
      outCanvas.width = outW;
      outCanvas.height = outH;
      this.fgCanvas.width = outW;
      this.fgCanvas.height = outH;
      this.bgCanvas.width = outW;
      this.bgCanvas.height = outH;
    }

    const outCtx = outCanvas.getContext('2d');
    const fgCtx = this.fgCanvas.getContext('2d', { willReadFrequently: true });
    const bgCtx = this.bgCanvas.getContext('2d');
    if (!outCtx || !fgCtx || !bgCtx) return false;

    // 4. Render chosen background layer
    let bgRgb: [number, number, number] = [44, 38, 34];
    bgCtx.save();
    bgCtx.clearRect(0, 0, outW, outH);

    if (options.mode === 'blur') {
      bgCtx.filter = 'blur(12px)';
      drawCoverCrop(
        bgCtx,
        video,
        video.videoWidth,
        video.videoHeight,
        -18,
        -18,
        outW + 36,
        outH + 36,
        options.mirror
      );
      bgCtx.filter = 'none';
      bgCtx.fillStyle = 'rgba(20, 16, 12, 0.12)';
      bgCtx.fillRect(0, 0, outW, outH);
    } else if (options.mode === 'curtain' && this.cachedCurtainId === options.curtainId) {
      drawCoverCrop(
        bgCtx,
        this.curtainCanvas,
        this.curtainCanvas.width,
        this.curtainCanvas.height,
        0,
        0,
        outW,
        outH,
        false
      );
      const vig = bgCtx.createRadialGradient(
        outW * 0.5,
        outH * 0.34,
        outW * 0.12,
        outW * 0.5,
        outH * 0.5,
        outW * 0.78
      );
      vig.addColorStop(0, 'rgba(255,244,225,0.06)');
      vig.addColorStop(1, 'rgba(18,12,8,0.38)');
      bgCtx.fillStyle = vig;
      bgCtx.fillRect(0, 0, outW, outH);
      bgRgb = this.cachedCurtainRgb;
    } else if (options.mode === 'upload' && options.uploadImage) {
      drawCoverCrop(
        bgCtx,
        options.uploadImage,
        options.uploadImage.naturalWidth || options.uploadImage.width,
        options.uploadImage.naturalHeight || options.uploadImage.height,
        0,
        0,
        outW,
        outH,
        false
      );
      if (this.cachedUploadImg !== options.uploadImage) {
        this.cachedUploadImg = options.uploadImage;
        this.cachedUploadRgb = sampleAverageRgb(this.bgCanvas);
      }
      bgRgb = this.cachedUploadRgb;
    } else {
      drawCoverCrop(outCtx, video, video.videoWidth, video.videoHeight, 0, 0, outW, outH, options.mirror);
      bgCtx.restore();
      return true;
    }
    bgCtx.restore();

    // 5. Cut out foreground subject using the choked + feathered mask
    fgCtx.save();
    fgCtx.clearRect(0, 0, outW, outH);
    fgCtx.globalCompositeOperation = 'source-over';
    drawCoverCrop(fgCtx, video, video.videoWidth, video.videoHeight, 0, 0, outW, outH, options.mirror);
    fgCtx.globalCompositeOperation = 'destination-in';
    drawCoverCrop(fgCtx, this.blurMaskCanvas, mw, mh, 0, 0, outW, outH, options.mirror);
    fgCtx.restore();

    // 6. Edge Color Decontamination & Spill Suppression (THE white-halo killer!)
    // Pull semi-transparent boundary pixels toward the new background tone so bright walls never glow.
    if (options.mode === 'curtain' || options.mode === 'upload') {
      const fgData = fgCtx.getImageData(0, 0, outW, outH);
      const px = fgData.data;
      const br = bgRgb[0];
      const bg = bgRgb[1];
      const bb = bgRgb[2];
      const bgLum = 0.2126 * br + 0.7152 * bg + 0.0722 * bb;

      for (let i = 0; i < px.length; i += 4) {
        const a = px[i + 3];
        if (a === 0 || a >= 250) continue;

        const alphaNorm = a / 255;
        // Aggressive decontamination near outer fringe where bright wall spill dominates
        const spill = (1 - alphaNorm) * (1 - alphaNorm) * 0.92 + (1 - alphaNorm) * 0.25;
        const r = px[i];
        const g = px[i + 1];
        const b = px[i + 2];
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;

        // If fringe pixel is noticeably brighter than background, pull it down strongly (kills white halos!)
        const brightBoost = lum > bgLum + 28 ? Math.min(0.96, spill * 1.45) : spill;
        px[i] = r + (br - r) * brightBoost;
        px[i + 1] = g + (bg - g) * brightBoost;
        px[i + 2] = b + (bb - b) * brightBoost;

        // Tighten faint outer wisps so zero ghost halo survives
        if (a < 38) {
          px[i + 3] = 0;
        } else {
          px[i + 3] = Math.round(Math.min(255, ((a - 32) / 223) * 255));
        }
      }
      fgCtx.putImageData(fgData, 0, 0);
    }

    // 7. Composite final studio frame: background + decontaminated subject
    outCtx.clearRect(0, 0, outW, outH);
    outCtx.drawImage(this.bgCanvas, 0, 0, outW, outH);
    outCtx.drawImage(this.fgCanvas, 0, 0, outW, outH);

    // 8. Subtle edge light-wrap from the new curtain so subject feels photographed in the booth
    if (options.mode === 'curtain' || options.mode === 'upload') {
      outCtx.save();
      outCtx.globalCompositeOperation = 'soft-light';
      outCtx.globalAlpha = 0.08;
      outCtx.fillStyle = `rgb(${Math.round(bgRgb[0])}, ${Math.round(bgRgb[1])}, ${Math.round(bgRgb[2])})`;
      outCtx.fillRect(0, 0, outW, outH);
      outCtx.restore();
    }

    return true;
  }
}
