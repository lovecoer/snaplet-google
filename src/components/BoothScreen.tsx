import {
  ArrowLeft,
  Camera,
  Download,
  FlipHorizontal2,
  MoreHorizontal,
  Palette,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Timer,
  Upload,
  Volume2,
  VolumeX,
  Zap,
  ZapOff,
} from 'lucide-react';
import { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { playCountdownTick, playShutterSound, triggerHaptic, unlockAudio } from '../lib/audio';
import { BACKDROP_PALETTE, loadCurtainImage, tintCurtainCanvas } from '../lib/backdrops';
import { ensureSegmenter, RealtimeBackdropCompositor } from '../lib/backgroundSegmenter';
import { FILTER_PRESETS, processPhotoFilter } from '../lib/filters';
import { triggerBlobDownload } from '../lib/shareExport';
import { createSamplePhotoCanvas, drawCoverCrop, drawSampleFrame } from '../lib/stripRenderer';
import { BackgroundMode, PhotoLayout } from '../lib/types';
import { BottomSheet } from './BottomSheet';

interface BoothScreenProps {
  layout: PhotoLayout;
  photos: HTMLCanvasElement[];
  filterIndex: number;
  timerSeconds: number;
  mirrored: boolean;
  soundEnabled: boolean;
  flashEnabled: boolean;
  curtainId: string;
  onChangePhotos: (photos: HTMLCanvasElement[]) => void;
  onChangeFilter: (index: number) => void;
  onChangeTimer: (seconds: number) => void;
  onToggleMirror: () => void;
  onToggleSound: () => void;
  onRequestFlashEnable: () => void;
  onDisableFlash: () => void;
  onChangeCurtain: (id: string) => void;
  onLeave: () => void;
  onDevelop: () => void;
}

type DockSheet = 'none' | 'filters' | 'backdrop' | 'timer' | 'more';

// 60fps CSS approximations for live mobile Safari video preview; captured stills use full LUTs.
const LIVE_CSS_FILTERS: string[] = [
  'none',
  'sepia(0.55) contrast(1.14) brightness(0.98) saturate(0.85)',
  'grayscale(1) contrast(1.22) brightness(0.97)',
  'grayscale(0.92) contrast(1.06) brightness(1.03) hue-rotate(185deg) saturate(0.6)',
  'sepia(0.22) contrast(0.94) brightness(1.05) saturate(0.62)',
  'contrast(0.98) saturate(0.68) sepia(0.14)',
  'contrast(1.16) brightness(1.03) saturate(0.82)',
];

function canvasToThumbUrl(src: HTMLCanvasElement, filterIndex: number): string {
  const tw = 160;
  const th = Math.round((tw * src.height) / Math.max(1, src.width));
  const c = document.createElement('canvas');
  c.width = tw;
  c.height = th;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(src, 0, 0, tw, th);
  processPhotoFilter(ctx, tw, th, filterIndex, false, 1, false);
  return c.toDataURL('image/jpeg', 0.78);
}

export function BoothScreen({
  layout,
  photos,
  filterIndex,
  timerSeconds,
  mirrored,
  soundEnabled,
  flashEnabled,
  curtainId,
  onChangePhotos,
  onChangeFilter,
  onChangeTimer,
  onToggleMirror,
  onToggleSound,
  onRequestFlashEnable,
  onDisableFlash,
  onChangeCurtain,
  onLeave,
  onDevelop,
}: BoothScreenProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const demoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveSegCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgUploadInputRef = useRef<HTMLInputElement | null>(null);
  const compositorRef = useRef<RealtimeBackdropCompositor | null>(null);
  const segReadyRef = useRef<boolean>(false);
  const streamRef = useRef<MediaStream | null>(null);
  const captureAbortRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);
  const photosRef = useRef<HTMLCanvasElement[]>(photos);
  photosRef.current = photos;

  const [sourceMode, setSourceMode] = useState<'idle' | 'live' | 'sample'>('idle');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraLoading, setCameraLoading] = useState(false);

  const [backgroundMode, setBackgroundMode] = useState<BackgroundMode>('original');
  const [uploadBgImg, setUploadBgImg] = useState<HTMLImageElement | null>(null);
  const [bgLoading, setBgLoading] = useState(false);
  const [bgFrameReady, setBgFrameReady] = useState(false);

  const [busy, setBusy] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [screenFlashActive, setScreenFlashActive] = useState(false);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [reviewIndex, setReviewIndex] = useState<number | null>(null);
  const [openSheet, setOpenSheet] = useState<DockSheet>('none');
  const [backdropNote, setBackdropNote] = useState('');
  const [downloadingCurtain, setDownloadingCurtain] = useState(false);
  const [sampleCursor, setSampleCursor] = useState(0);

  const totalShots = layout.count;
  const filledCount = photos.filter(Boolean).length;
  const allFilled = filledCount >= totalShots;
  const isPortraitLayout = layout.ratio < 0.9;

  // Build filtered thumbnail data URLs whenever photos or filter change
  const thumbUrls = useMemo(
    () => photos.map((p) => (p ? canvasToThumbUrl(p, filterIndex) : '')),
    [photos, filterIndex]
  );

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (requestedFacing: 'user' | 'environment' = facingMode) => {
      unlockAudio();
      setCameraError(null);
      setCameraLoading(true);
      captureAbortRef.current = true;
      stopCamera();

      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera access is unavailable in this browser. Try sample mode below.');
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: requestedFacing },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });
        if (!mountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setFacingMode(requestedFacing);
        setSourceMode('live');
      } catch (err) {
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Camera permission was blocked. Allow camera in Safari Settings or use sample mode.'
            : 'Could not start the camera here. Try sample mode to test the booth.';
        setCameraError(msg);
        setSourceMode('idle');
      } finally {
        if (mountedRef.current) setCameraLoading(false);
      }
    },
    [facingMode, stopCamera]
  );

  // Clean up camera stream on unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      captureAbortRef.current = true;
      stopCamera();
    };
  }, [stopCamera]);

  // Draw abstract sample live preview whenever sample mode is active
  useEffect(() => {
    if (sourceMode !== 'sample' || !demoCanvasRef.current) return;
    const c = demoCanvasRef.current;
    const w = 640;
    const h = Math.round(w / layout.ratio);
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (ctx) {
      drawSampleFrame(ctx, w, h, sampleCursor);
    }
  }, [sourceMode, sampleCursor, layout.ratio]);

  // Real-time local MediaPipe segmentation loop when a backdrop mode is active on live camera
  useEffect(() => {
    if (sourceMode !== 'live' || backgroundMode === 'original') {
      segReadyRef.current = false;
      setBgFrameReady(false);
      setBgLoading(false);
      return;
    }

    let cancelled = false;
    let rafId = 0;

    if (!compositorRef.current) {
      compositorRef.current = new RealtimeBackdropCompositor();
    }
    const compositor = compositorRef.current;

    setBgLoading(true);
    setBackdropNote('Loading background cutout model…');

    void (async () => {
      try {
        const tasks: Array<Promise<unknown>> = [ensureSegmenter()];
        if (backgroundMode === 'curtain') {
          tasks.push(compositor.prepareCurtain(curtainId));
        }
        const [segmenter] = (await Promise.all(tasks)) as [Awaited<ReturnType<typeof ensureSegmenter>>];
        if (cancelled) return;

        setBgLoading(false);
        setBackdropNote('');

        const shouldMirror = mirrored && facingMode === 'user';
        const tick = () => {
          if (cancelled) return;
          const video = videoRef.current;
          const outCanvas = liveSegCanvasRef.current;
          if (video && outCanvas) {
            const ok = compositor.renderFrame(outCanvas, video, segmenter, {
              mode: backgroundMode,
              curtainId,
              uploadImage: uploadBgImg,
              mirror: shouldMirror,
              targetRatio: layout.ratio,
            });
            if (ok && !segReadyRef.current) {
              segReadyRef.current = true;
              setBgFrameReady(true);
            }
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch {
        if (!cancelled) {
          setBgLoading(false);
          setBgFrameReady(false);
          segReadyRef.current = false;
          setBackdropNote('Background model could not load here. Using original camera.');
          setBackgroundMode('original');
        }
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [backgroundMode, curtainId, facingMode, layout.ratio, mirrored, sourceMode, uploadBgImg]);

  const handleUploadBackdrop = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setUploadBgImg(img);
      setBackgroundMode('upload');
      setBackdropNote(sourceMode === 'live' ? '' : 'Enable live camera to see your background.');
    };
    img.onerror = () => {
      setBackdropNote('Could not load that image.');
    };
    img.src = url;
    e.target.value = '';
  };

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const grabSingleFrame = useCallback(
    (slotIndex: number): HTMLCanvasElement => {
      const targetW = layout.cols === 1 ? 760 : 800;
      const targetH = Math.round(targetW / layout.ratio);

      if (sourceMode === 'sample') {
        return createSamplePhotoCanvas(targetW, targetH, slotIndex + sampleCursor);
      }

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');

      // Capture directly from the real-time segmented canvas when a backdrop is active
      if (ctx && backgroundMode !== 'original' && segReadyRef.current && liveSegCanvasRef.current) {
        const seg = liveSegCanvasRef.current;
        if (seg.width > 0 && seg.height > 0) {
          drawCoverCrop(ctx, seg, seg.width, seg.height, 0, 0, targetW, targetH, false);
          return canvas;
        }
      }

      const video = videoRef.current;
      if (ctx && video && video.videoWidth > 0 && video.videoHeight > 0) {
        const shouldMirror = mirrored && facingMode === 'user';
        drawCoverCrop(
          ctx,
          video,
          video.videoWidth,
          video.videoHeight,
          0,
          0,
          targetW,
          targetH,
          shouldMirror
        );
      }
      return canvas;
    },
    [backgroundMode, facingMode, layout.cols, layout.ratio, mirrored, sampleCursor, sourceMode]
  );

  const captureSlotWithTimer = useCallback(
    async (slotIndex: number) => {
      const waitSec = timerSeconds;
      if (waitSec > 0) {
        for (let s = waitSec; s >= 1; s--) {
          if (captureAbortRef.current || !mountedRef.current) return false;
          setCountdown(s);
          playCountdownTick(soundEnabled, s === 1);
          triggerHaptic(8);
          await sleep(1000);
        }
      }
      if (captureAbortRef.current || !mountedRef.current) return false;
      setCountdown(null);

      // Optional warm-white full-screen flash 450ms prior to shutter
      if (flashEnabled) {
        setScreenFlashActive(true);
        await sleep(450);
        if (captureAbortRef.current || !mountedRef.current) {
          setScreenFlashActive(false);
          return false;
        }
      }

      const frame = grabSingleFrame(slotIndex);
      playShutterSound(soundEnabled);
      triggerHaptic([16, 24, 16]);
      setShutterFlash(true);
      setTimeout(() => setShutterFlash(false), 180);

      if (flashEnabled) {
        await sleep(220);
        setScreenFlashActive(false);
      }

      const next = [...photosRef.current];
      while (next.length < totalShots) next.push(null as unknown as HTMLCanvasElement);
      next[slotIndex] = frame;
      photosRef.current = next;
      onChangePhotos(next.slice(0, totalShots));
      if (sourceMode === 'sample') {
        setSampleCursor((c) => c + 1);
      }
      return true;
    },
    [flashEnabled, grabSingleFrame, onChangePhotos, soundEnabled, sourceMode, timerSeconds, totalShots]
  );

  const handleCaptureSequence = async () => {
    unlockAudio();
    setReviewIndex(null);
    setOpenSheet('none');

    if (busy) {
      captureAbortRef.current = true;
      setBusy(false);
      setCountdown(null);
      setScreenFlashActive(false);
      return;
    }

    if (allFilled) {
      stopCamera();
      onDevelop();
      return;
    }

    captureAbortRef.current = false;
    setBusy(true);

    try {
      for (let i = 0; i < totalShots; i++) {
        if (captureAbortRef.current || !mountedRef.current) break;
        if (photosRef.current[i]) continue;
        const ok = await captureSlotWithTimer(i);
        if (!ok) break;
        if (i < totalShots - 1 && !photosRef.current[i + 1] && !captureAbortRef.current) {
          await sleep(650);
        }
      }
    } finally {
      if (mountedRef.current) {
        setBusy(false);
        setCountdown(null);
        setScreenFlashActive(false);
      }
    }
  };

  const handleRetakeSlot = async (slotIndex: number) => {
    unlockAudio();
    setReviewIndex(null);
    setOpenSheet('none');
    captureAbortRef.current = false;
    setBusy(true);
    try {
      await captureSlotWithTimer(slotIndex);
    } finally {
      if (mountedRef.current) {
        setBusy(false);
        setCountdown(null);
        setScreenFlashActive(false);
      }
    }
  };

  const handleSwitchCamera = async () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setOpenSheet('none');
    if (sourceMode === 'live') {
      await startCamera(nextFacing);
    } else {
      setFacingMode(nextFacing);
    }
  };

  const handleResetShots = () => {
    captureAbortRef.current = true;
    setBusy(false);
    setCountdown(null);
    setReviewIndex(null);
    onChangePhotos([]);
    setOpenSheet('none');
  };

  const handleDownloadCurtain = async () => {
    setDownloadingCurtain(true);
    setBackdropNote('');
    try {
      const img = await loadCurtainImage();
      const c = document.createElement('canvas');
      c.width = 1672;
      c.height = 941;
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.drawImage(img, 0, 0, c.width, c.height);
      tintCurtainCanvas(ctx, c.width, c.height, curtainId);
      const blob = await new Promise<Blob>((resolve, reject) =>
        c.toBlob((b) => (b ? resolve(b) : reject(new Error('Export failed'))), 'image/jpeg', 0.92)
      );
      triggerBlobDownload(blob, `snaplet-curtain-${curtainId}.jpg`);
      setBackdropNote(`Saved ${BACKDROP_PALETTE.find((b) => b.id === curtainId)?.name || 'curtain'} backdrop.`);
    } catch {
      setBackdropNote('Could not generate curtain image.');
    } finally {
      setDownloadingCurtain(false);
    }
  };

  const canCapture = sourceMode !== 'idle' || allFilled;
  const activeFilter = FILTER_PRESETS[filterIndex] || FILTER_PRESETS[0];

  const hintText = busy
    ? countdown
      ? `Hold still — shot in ${countdown}…`
      : 'Taking photo…'
    : allFilled
      ? 'Tap Develop photos to print your strip, or tap any photo to retake.'
      : sourceMode === 'idle'
        ? 'Enable your camera or try sample mode to begin.'
        : 'Ready when you are.';

  return (
    <div
      className="page-enter min-h-[100dvh] w-full max-w-[430px] mx-auto flex flex-col justify-between"
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      {/* Compact single-row mobile header */}
      <header className="h-[50px] px-3 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => {
            captureAbortRef.current = true;
            onLeave();
          }}
          className="min-h-[44px] px-2 flex items-center gap-1.5 text-[14px] font-medium text-[#3b362e] active:opacity-60 whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Layouts</span>
        </button>

        <span className="text-[13px] font-semibold tabular-nums text-[#3b362e] whitespace-nowrap">
          {filledCount} / {totalShots} photos
        </span>

        <button
          type="button"
          onClick={onToggleSound}
          aria-pressed={soundEnabled}
          aria-label={soundEnabled ? 'Mute shutter sound' : 'Unmute shutter sound'}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[#3b362e] active:bg-[#dfd5c4]"
        >
          {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5 opacity-60" />}
        </button>
      </header>

      {/* Main booth cabinet centered comfortably for one-hand mobile reach */}
      <main className="flex-1 flex flex-col justify-center px-3 py-1 min-h-0">
        <div className="w-full flex flex-col">
          {/* Full-width illuminated acrylic Snaplet! sign */}
          <div className="sign-glow acrylic-sign-frame z-20">
            <img
              src="/assets/images/landing-sign.jpg"
              alt="Snaplet! illuminated acrylic sign"
              draggable={false}
              className="w-full aspect-[856/234] object-cover block"
            />
          </div>

          <div className="metal-casing rounded-b-[20px] px-2.5 pt-2 pb-2.5 border-x border-b border-[#b9b1a2]/80 -mt-[2px] flex flex-col">

          {/* Tally LED dot (functional indicator: glows during countdown / capture) */}
          <div className="flex justify-center mb-2">
            <div
              className={`w-2.5 h-2.5 rounded-full border border-black/30 transition-colors duration-150 ${
                busy
                  ? 'bg-[#e35b4f] shadow-[0_0_10px_#e35b4f]'
                  : sourceMode === 'live'
                    ? 'bg-[#4f8a5b]'
                    : 'bg-[#5c554c]'
              }`}
              aria-hidden="true"
            />
          </div>

          {/* Capture stage: live preview + layout-aware thumbnail bank */}
          <div
            className={`booth-interior-bg rounded-[14px] p-2.5 shadow-[inset_0_5px_18px_rgba(0,0,0,0.6)] flex gap-2.5 ${
              isPortraitLayout ? 'flex-row items-stretch' : 'flex-col'
            }`}
          >
            {/* Camera viewport cropped to exact layout aspect ratio */}
            <div
              className="relative flex-1 overflow-hidden rounded-[8px] bg-[#171310] shadow-[inset_0_0_0_1px_rgba(255,245,228,0.16)]"
              style={{
                aspectRatio: `${layout.ratio}`,
                maxHeight: isPortraitLayout ? '42dvh' : '38dvh',
                marginInline: 'auto',
                width: '100%',
              }}
            >
              {/* Live camera feed (stays mounted for segmentation source) */}
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                aria-label="Live camera preview"
                className={`w-full h-full object-cover transition-[filter] duration-150 ${
                  sourceMode === 'live' && !(backgroundMode !== 'original' && bgFrameReady)
                    ? 'block'
                    : 'hidden'
                }`}
                style={{
                  transform: mirrored && facingMode === 'user' ? 'scaleX(-1)' : 'none',
                  filter: LIVE_CSS_FILTERS[filterIndex] || 'none',
                }}
              />

              {/* Real-time segmented backdrop canvas */}
              <canvas
                ref={liveSegCanvasRef}
                aria-label="Camera preview with virtual background"
                className={`w-full h-full object-cover transition-[filter] duration-150 ${
                  sourceMode === 'live' && backgroundMode !== 'original' && bgFrameReady
                    ? 'block'
                    : 'hidden'
                }`}
                style={{
                  filter: LIVE_CSS_FILTERS[filterIndex] || 'none',
                }}
              />

              {bgLoading && sourceMode === 'live' && (
                <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/60 backdrop-blur-sm text-[11px] font-medium text-[#fff6e6] whitespace-nowrap">
                  Loading background…
                </div>
              )}

              {/* Sample mode preview */}
              <canvas
                ref={demoCanvasRef}
                aria-label="Sample preview"
                className={`w-full h-full object-cover ${sourceMode === 'sample' ? 'block' : 'hidden'}`}
                style={{ filter: LIVE_CSS_FILTERS[filterIndex] || 'none' }}
              />

              {/* Idle / enable camera overlay */}
              {sourceMode === 'idle' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center bg-gradient-to-b from-[#2a2119] to-[#19130f]">
                  <Camera className="w-7 h-7 text-[#d7c6ae] mb-2" aria-hidden="true" />
                  <p className="text-[12px] font-medium tracking-wider text-[#e9dcc7] mb-3">
                    {cameraLoading ? 'Opening camera…' : 'Camera preview'}
                  </p>
                  <button
                    type="button"
                    onClick={() => startCamera(facingMode)}
                    disabled={cameraLoading}
                    className="min-h-[44px] px-5 rounded-full bg-[#f4ead7] text-[#242019] font-semibold text-[13px] shadow-md active:scale-95"
                  >
                    {cameraLoading ? 'Starting…' : 'Enable camera'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudio();
                      setCameraError(null);
                      setSourceMode('sample');
                    }}
                    className="min-h-[40px] mt-1.5 px-3 text-[12px] text-[#d6c7b0] underline underline-offset-4 active:text-white"
                  >
                    Try sample mode
                  </button>
                  {cameraError && (
                    <p className="text-[11px] leading-snug text-[#f2b8ad] mt-2 max-w-[240px]">
                      {cameraError}
                    </p>
                  )}
                </div>
              )}

              {/* Photo review / explicit retake overlay */}
              {reviewIndex !== null && thumbUrls[reviewIndex] && (
                <div className="absolute inset-0 z-20 bg-[#14100d] flex flex-col">
                  <img
                    src={thumbUrls[reviewIndex]}
                    alt={`Photo ${reviewIndex + 1} preview`}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-2 left-2 px-2.5 py-1 rounded-md bg-black/65 text-[#fff6e6] text-[11px] font-medium">
                    Photo {reviewIndex + 1}
                  </div>
                  <div className="absolute inset-x-0 bottom-0 p-2.5 flex items-center justify-between gap-2 bg-gradient-to-t from-black/80 to-transparent">
                    <button
                      type="button"
                      onClick={() => setReviewIndex(null)}
                      className="min-h-[42px] px-3.5 rounded-full bg-white/90 text-[#242019] font-semibold text-[12px] flex items-center gap-1 active:scale-95"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRetakeSlot(reviewIndex)}
                      disabled={busy || sourceMode === 'idle'}
                      className="min-h-[42px] px-3.5 rounded-full bg-[#24221f] border border-white/25 text-[#fff6e6] font-semibold text-[12px] flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Retake
                    </button>
                  </div>
                </div>
              )}

              {/* Subtle corner count label when active */}
              {sourceMode !== 'idle' && reviewIndex === null && (
                <div className="pointer-events-none absolute top-2 inset-x-2 flex items-center justify-between text-[11px] font-medium text-[#fff8ec] drop-shadow">
                  <span className="bg-black/45 backdrop-blur-sm px-2 py-0.5 rounded-md">
                    {sourceMode === 'sample' ? 'Sample' : 'Live'} · {activeFilter.name}
                  </span>
                  <span className="bg-black/45 backdrop-blur-sm px-2 py-0.5 rounded-md tabular-nums">
                    {Math.min(filledCount + 1, totalShots)} / {totalShots}
                  </span>
                </div>
              )}

              {/* Giant crisp countdown numeral */}
              {countdown !== null && (
                <div
                  aria-live="polite"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20"
                >
                  <span className="font-display text-[84px] font-bold text-[#fffaf0] drop-shadow-[0_6px_24px_rgba(0,0,0,0.6)] tabular-nums">
                    {countdown}
                  </span>
                </div>
              )}

              {/* Shutter flash */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 bg-[#fffaf0] transition-opacity duration-150 ${
                  shutterFlash ? 'opacity-95' : 'opacity-0'
                }`}
              />
            </div>

            {/* Thumbnail bank — vertical for Tall portrait, horizontal for landscape/square */}
            <div
              aria-label="Captured photos"
              className={
                isPortraitLayout
                  ? 'w-[54px] flex flex-col justify-center gap-1.5 shrink-0'
                  : 'flex items-center justify-center gap-1.5 overflow-x-auto no-scrollbar'
              }
            >
              {Array.from({ length: totalShots }).map((_, i) => {
                const url = thumbUrls[i];
                const isSelected = reviewIndex === i;
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={!url || busy}
                    onClick={() => setReviewIndex(isSelected ? null : i)}
                    aria-label={url ? `Review photo ${i + 1}` : `Empty slot ${i + 1}`}
                    className={`relative overflow-hidden rounded-[4px] border transition-all active:scale-95 ${
                      isPortraitLayout ? 'w-full' : 'flex-1 max-w-[74px]'
                    } ${
                      isSelected
                        ? 'border-[#fff4dc] ring-2 ring-[#fff4dc]/60'
                        : url
                          ? 'border-[#e8d9c0]/65'
                          : 'border-[#c2b29b]/35 bg-black/35'
                    }`}
                    style={{ aspectRatio: `${layout.ratio}` }}
                  >
                    {url ? (
                      <img src={url} alt="" className="w-full h-full object-cover block" />
                    ) : (
                      <span className="text-[10px] font-medium text-[#bfa98c] tabular-nums">
                        {i + 1}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Physical Shutter Bank right under thumb */}
          <div className="py-3 flex flex-col items-center">
            <button
              type="button"
              disabled={!canCapture && !busy}
              onClick={handleCaptureSequence}
              className={`physical-shutter-btn min-w-[200px] min-h-[52px] px-7 rounded-full font-display font-semibold text-[15px] tracking-tight text-[#242019] disabled:opacity-45 ${
                busy ? 'is-stop' : ''
              }`}
            >
              {busy ? 'Stop' : allFilled ? 'Develop photos →' : 'Capture'}
            </button>
          </div>

          {/* Continuous dark glass 5-button tool dock */}
          <nav
            aria-label="Camera controls"
            className="grid grid-cols-5 rounded-[14px] bg-[#1e1b17] text-[#f1e7d5] p-1 shadow-inner border border-white/10"
          >
            <button
              type="button"
              onClick={() => setOpenSheet('filters')}
              className="min-h-[50px] rounded-[10px] flex flex-col items-center justify-center gap-1 text-[10px] font-medium active:bg-white/10"
            >
              <SlidersHorizontal className="w-[18px] h-[18px]" />
              <span>Filters</span>
            </button>
            <button
              type="button"
              onClick={() => setOpenSheet('backdrop')}
              className="min-h-[50px] rounded-[10px] flex flex-col items-center justify-center gap-1 text-[10px] font-medium active:bg-white/10"
            >
              <Palette className="w-[18px] h-[18px]" />
              <span>Backdrop</span>
            </button>
            <button
              type="button"
              onClick={() => setOpenSheet('timer')}
              className="min-h-[50px] rounded-[10px] flex flex-col items-center justify-center gap-1 text-[10px] font-medium active:bg-white/10"
            >
              <Timer className="w-[18px] h-[18px]" />
              <span className="tabular-nums">{timerSeconds === 0 ? 'Off' : `${timerSeconds}s`}</span>
            </button>
            <button
              type="button"
              onClick={() => (flashEnabled ? onDisableFlash() : onRequestFlashEnable())}
              aria-pressed={flashEnabled}
              className={`min-h-[50px] rounded-[10px] flex flex-col items-center justify-center gap-1 text-[10px] font-medium active:bg-white/10 ${
                flashEnabled ? 'text-[#ffd87a]' : ''
              }`}
            >
              {flashEnabled ? (
                <Zap className="w-[18px] h-[18px]" />
              ) : (
                <ZapOff className="w-[18px] h-[18px] opacity-80" />
              )}
              <span>{flashEnabled ? 'Flash on' : 'Flash'}</span>
            </button>
            <button
              type="button"
              onClick={() => setOpenSheet('more')}
              className="min-h-[50px] rounded-[10px] flex flex-col items-center justify-center gap-1 text-[10px] font-medium active:bg-white/10"
            >
              <MoreHorizontal className="w-[18px] h-[18px]" />
              <span>More</span>
            </button>
          </nav>
          </div>
        </div>

        <p aria-live="polite" className="text-[12px] text-[#665f54] text-center mt-2.5 px-2 min-h-[18px]">
          {hintText}
        </p>
      </main>

      {/* Filters Bottom Sheet */}
      <BottomSheet
        open={openSheet === 'filters'}
        onClose={() => setOpenSheet('none')}
        title="Film filters"
        compact
      >
        <div className="grid grid-cols-2 gap-2.5 pb-2">
          {FILTER_PRESETS.map((preset, idx) => {
            const active = filterIndex === idx;
            return (
              <button
                key={preset.name}
                type="button"
                onClick={() => {
                  onChangeFilter(idx);
                  triggerHaptic(8);
                }}
                className={`min-h-[58px] rounded-[14px] px-3.5 py-2.5 text-left transition-all active:scale-[0.98] ${
                  active
                    ? 'bg-[#24221f] text-[#fffdf5] shadow-md'
                    : 'bg-[#ece3d2] text-[#24221e]'
                }`}
              >
                <div className="text-[14px] font-semibold leading-tight">{preset.name}</div>
                <div className={`text-[11px] mt-0.5 ${active ? 'text-[#d8ccb8]' : 'text-[#6c655a]'}`}>
                  {preset.desc}
                </div>
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {/* Backdrop Curtain Bottom Sheet */}
      <BottomSheet
        open={openSheet === 'backdrop'}
        onClose={() => setOpenSheet('none')}
        title="Background"
        compact
      >
        <p className="text-[13px] text-[#665f54] mb-3 leading-snug">
          Cut out yourself in real time over a built-in curtain, soft blur, or your own photo. Runs locally on your device.
        </p>

        {/* Original / Blur / Upload mode chips */}
        <div className="grid grid-cols-3 gap-2 mb-3">
          <button
            type="button"
            aria-pressed={backgroundMode === 'original'}
            onClick={() => {
              setBackgroundMode('original');
              setBackdropNote('');
            }}
            className={`min-h-[44px] rounded-[12px] text-[13px] font-semibold transition-all ${
              backgroundMode === 'original'
                ? 'bg-[#24221f] text-[#fffdf5]'
                : 'bg-[#ece3d2] text-[#24221e]'
            }`}
          >
            Original
          </button>
          <button
            type="button"
            aria-pressed={backgroundMode === 'blur'}
            onClick={() => {
              setBackgroundMode('blur');
              if (sourceMode !== 'live') {
                setBackdropNote('Enable live camera to see background blur.');
              }
            }}
            className={`min-h-[44px] rounded-[12px] text-[13px] font-semibold transition-all ${
              backgroundMode === 'blur'
                ? 'bg-[#24221f] text-[#fffdf5]'
                : 'bg-[#ece3d2] text-[#24221e]'
            }`}
          >
            Blur
          </button>
          <button
            type="button"
            aria-pressed={backgroundMode === 'upload'}
            onClick={() => bgUploadInputRef.current?.click()}
            className={`min-h-[44px] rounded-[12px] text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-all ${
              backgroundMode === 'upload'
                ? 'bg-[#24221f] text-[#fffdf5]'
                : 'bg-[#ece3d2] text-[#24221e]'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload</span>
          </button>
          <input
            ref={bgUploadInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={handleUploadBackdrop}
          />
        </div>

        <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-2">
          {BACKDROP_PALETTE.map((b) => {
            const active = backgroundMode === 'curtain' && curtainId === b.id;
            return (
              <button
                key={b.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  onChangeCurtain(b.id);
                  setBackgroundMode('curtain');
                  if (sourceMode !== 'live') {
                    setBackdropNote('Enable live camera to preview the curtain behind you.');
                  }
                }}
                className="flex flex-col items-center gap-1.5 shrink-0 min-w-[66px] active:scale-95"
              >
                <span
                  className={`w-[58px] h-[58px] rounded-[12px] bg-cover bg-center border-2 transition-all ${
                    active ? 'border-[#24221f] shadow-md scale-[1.03]' : 'border-transparent'
                  }`}
                  style={{
                    backgroundImage: `url(/assets/backdrops/thumb-${b.id}.jpg)`,
                    backgroundColor: b.swatch,
                  }}
                />
                <span className={`text-[11px] ${active ? 'font-semibold text-[#24221e]' : 'text-[#6c655a]'}`}>
                  {b.name.split(' ')[0]}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleDownloadCurtain}
          disabled={downloadingCurtain}
          className="mt-3 w-full min-h-[46px] rounded-full bg-[#ece3d2] text-[#24221e] font-semibold text-[13px] flex items-center justify-center gap-2 active:scale-[0.98]"
        >
          <Download className="w-4 h-4" />
          <span>{downloadingCurtain ? 'Preparing curtain…' : 'Download curtain JPEG'}</span>
        </button>

        {backdropNote && (
          <p className="text-[12px] text-[#5e574c] text-center mt-2 leading-snug">{backdropNote}</p>
        )}
      </BottomSheet>

      {/* Timer Bottom Sheet */}
      <BottomSheet
        open={openSheet === 'timer'}
        onClose={() => setOpenSheet('none')}
        title="Countdown timer"
        compact
      >
        <div className="grid grid-cols-4 gap-2.5 pb-2">
          {[0, 3, 5, 10].map((sec) => {
            const active = timerSeconds === sec;
            return (
              <button
                key={sec}
                type="button"
                onClick={() => {
                  onChangeTimer(sec);
                  setOpenSheet('none');
                }}
                className={`min-h-[54px] rounded-[14px] font-semibold text-[15px] tabular-nums transition-all active:scale-95 ${
                  active ? 'bg-[#24221f] text-[#fffdf5]' : 'bg-[#ece3d2] text-[#24221e]'
                }`}
              >
                {sec === 0 ? 'Off' : `${sec}s`}
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {/* More Settings Bottom Sheet */}
      <BottomSheet
        open={openSheet === 'more'}
        onClose={() => setOpenSheet('none')}
        title="Camera settings"
        compact
      >
        <div className="space-y-2 pb-2">
          <button
            type="button"
            onClick={() => {
              onToggleMirror();
              triggerHaptic(8);
            }}
            className="w-full min-h-[50px] rounded-[14px] bg-[#ece3d2] px-4 flex items-center justify-between text-[14px] font-medium active:scale-[0.99]"
          >
            <span className="flex items-center gap-2.5">
              <FlipHorizontal2 className="w-4 h-4" />
              Mirror selfie camera
            </span>
            <span className="text-[13px] font-semibold">{mirrored ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            onClick={handleSwitchCamera}
            className="w-full min-h-[50px] rounded-[14px] bg-[#ece3d2] px-4 flex items-center justify-between text-[14px] font-medium active:scale-[0.99]"
          >
            <span className="flex items-center gap-2.5">
              <RefreshCw className="w-4 h-4" />
              Switch camera
            </span>
            <span className="text-[13px] text-[#665f54]">
              {facingMode === 'user' ? 'Front' : 'Back'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleResetShots}
            disabled={filledCount === 0}
            className="w-full min-h-[50px] rounded-[14px] bg-[#f4e0dc] text-[#8d2d23] px-4 flex items-center justify-between text-[14px] font-medium active:scale-[0.99] disabled:opacity-45"
          >
            <span className="flex items-center gap-2.5">
              <RotateCcw className="w-4 h-4" />
              Reset all shots
            </span>
            <span className="text-[12px] tabular-nums">{filledCount} taken</span>
          </button>
        </div>
      </BottomSheet>

      {/* Warm-white full-viewport optional screen flash */}
      <div
        aria-hidden="true"
        className={`fixed inset-0 z-[80] pointer-events-none bg-[#fffaf0] transition-opacity duration-75 ${
          screenFlashActive ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
}
