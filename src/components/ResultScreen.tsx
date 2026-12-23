import {
  ArrowLeft,
  ChevronDown,
  Download,
  Film,
  Image as ImageIcon,
  Maximize2,
  Printer,
  Share2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { triggerHaptic } from '../lib/audio';
import { FILTER_PRESETS } from '../lib/filters';
import { defaultPaperForLayout, ENTRY_LAYOUT_ORDER, LAYOUT_PRESETS, PAPER_COLORS } from '../lib/layouts';
import {
  createInitialScrapbook,
  drawScrapbookCanvas,
  preloadScrapbookAssets,
} from '../lib/scrapbookEngine';
import { buildZipBlob, canvasToBlob, shareOrDownloadBlob } from '../lib/shareExport';
import { renderStoryStillBlob, renderStoryStillPreviewUrl, renderStoryVideo } from '../lib/storyRenderer';
import { renderPhotoStrip } from '../lib/stripRenderer';
import { LayoutId, PhotoLayout, ResultTab, ScrapbookState } from '../lib/types';
import { BottomSheet } from './BottomSheet';
import { MiniPaperPreview } from './MiniPaperPreview';
import { ScrapbookStudio } from './ScrapbookStudio';

interface ResultScreenProps {
  photos: HTMLCanvasElement[];
  layout: PhotoLayout;
  filterIndex: number;
  paperColor: string;
  enhance: boolean;
  softGlowChoices: Record<number, boolean>;
  grunge: number;
  vignette: number;
  showDate: boolean;
  showLogo: boolean;
  sessionDate: Date;
  logoCanvas: HTMLCanvasElement | null;
  logoUrl: string | null;
  onChangeFilter: (index: number) => void;
  onChangePaperColor: (hex: string) => void;
  onChangeEnhance: (val: boolean) => void;
  onToggleSoftGlow: (filterIdx: number, val: boolean) => void;
  onChangeGrunge: (val: number) => void;
  onChangeVignette: (val: number) => void;
  onChangeShowDate: (val: boolean) => void;
  onChangeShowLogo: (val: boolean) => void;
  onChangeLayout: (id: LayoutId) => void;
  onBackToBooth: () => void;
  onRequestNewSession: () => void;
}

export function ResultScreen({
  photos,
  layout,
  filterIndex,
  paperColor,
  enhance,
  softGlowChoices,
  grunge,
  vignette,
  showDate,
  showLogo,
  sessionDate,
  logoCanvas,
  logoUrl,
  onChangeFilter,
  onChangePaperColor,
  onChangeEnhance,
  onToggleSoftGlow,
  onChangeGrunge,
  onChangeVignette,
  onChangeShowDate,
  onChangeShowLogo,
  onChangeLayout,
  onBackToBooth,
  onRequestNewSession,
}: ResultScreenProps) {
  const [tab, setTab] = useState<ResultTab>('edit');
  const [printAnimated, setPrintAnimated] = useState(false);
  const [layoutSheetOpen, setLayoutSheetOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewActualSize, setPreviewActualSize] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const [moreExportsOpen, setMoreExportsOpen] = useState(false);
  const [storyPreviewUrl, setStoryPreviewUrl] = useState('');
  const [storyBusy, setStoryBusy] = useState(false);
  const [storyProgress, setStoryProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [studioZoom, setStudioZoom] = useState(1);
  const storyAbortRef = useRef<(() => void) | null>(null);

  const softGlowEnabled = filterIndex !== 1 && Boolean(softGlowChoices[filterIndex]);

  // Render full strip canvas + individual filtered photo frames
  const rendered = useMemo(
    () =>
      renderPhotoStrip({
        photos,
        layout,
        filterIndex,
        enhance,
        softGlow: softGlowEnabled,
        grunge,
        vignette,
        paperColor,
        showLogo,
        showDate,
        date: sessionDate,
        logoCanvas,
      }),
    [photos, layout, filterIndex, enhance, softGlowEnabled, grunge, vignette, paperColor, showLogo, showDate, sessionDate, logoCanvas]
  );

  const stripUrl = useMemo(() => rendered.canvas.toDataURL('image/png'), [rendered]);

  // Scrapbook state + undo/redo history
  const [studioState, setStudioState] = useState<ScrapbookState>(() =>
    createInitialScrapbook(rendered.canvas, rendered.photoCanvases.length)
  );
  const [history, setHistory] = useState<ScrapbookState[]>([]);
  const [future, setFuture] = useState<ScrapbookState[]>([]);

  const updateStudio = (next: ScrapbookState, recordHistory = true) => {
    if (recordHistory) {
      setHistory((prev) => [...prev.slice(-24), studioState]);
      setFuture([]);
    }
    setStudioState(next);
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [studioState, ...f.slice(0, 24)]);
    setStudioState(prev);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setHistory((h) => [...h.slice(-24), studioState]);
    setStudioState(next);
  };

  const handleResetCanvas = () => {
    updateStudio(createInitialScrapbook(rendered.canvas, rendered.photoCanvases.length), true);
  };

  // Trigger the physical dispenser drop animation once on arrival
  useEffect(() => {
    const t = setTimeout(() => setPrintAnimated(true), 80);
    return () => {
      clearTimeout(t);
      storyAbortRef.current?.();
    };
  }, []);

  // Build Story preview thumbnail lazily when Story sheet opens
  useEffect(() => {
    if (!storyOpen) return;
    let alive = true;
    void renderStoryStillPreviewUrl(rendered.canvas).then((url) => {
      if (alive) setStoryPreviewUrl(url);
    });
    return () => {
      alive = false;
    };
  }, [storyOpen, rendered.canvas]);

  const canShareStory = layout.cols === 1;

  const handleSavePhotos = async () => {
    setStatusMsg('Preparing photo strip…');
    try {
      const blob = await canvasToBlob(rendered.canvas, 'image/png');
      const res = await shareOrDownloadBlob(blob, 'snaplet-photo-strip.png', 'Snaplet! Photo Strip');
      setStatusMsg(res === 'shared' ? 'Opened share sheet.' : res === 'cancelled' ? '' : 'Saved PNG photo strip.');
      triggerHaptic(12);
    } catch {
      setStatusMsg('Could not save photo strip.');
    }
  };

  const handleDownloadIndividualZip = async () => {
    setStatusMsg('Bundling individual photos…');
    try {
      const files = await Promise.all(
        rendered.photoCanvases.map(async (c, i) => ({
          name: `snaplet-photo-${i + 1}.png`,
          blob: await canvasToBlob(c, 'image/png'),
        }))
      );
      const zip = await buildZipBlob(files);
      const res = await shareOrDownloadBlob(zip, 'snaplet-photos.zip', 'Snaplet! Individual Photos');
      setStatusMsg(res === 'shared' ? 'Opened share sheet.' : res === 'cancelled' ? '' : 'Saved ZIP of individual photos.');
    } catch {
      setStatusMsg('Could not bundle individual photos.');
    }
  };

  const handleSaveScrapbookPng = async () => {
    setStatusMsg('Rendering scrapbook…');
    try {
      await preloadScrapbookAssets(studioState);
      const c = document.createElement('canvas');
      drawScrapbookCanvas(c, studioState, rendered.canvas, rendered.photoCanvases, false);
      const blob = await canvasToBlob(c, 'image/png');
      const res = await shareOrDownloadBlob(blob, `snaplet-scrapbook-${studioState.ratio}.png`, 'Snaplet! Scrapbook');
      setStatusMsg(res === 'shared' ? 'Opened share sheet.' : res === 'cancelled' ? '' : 'Saved scrapbook PNG.');
    } catch {
      setStatusMsg('Could not render scrapbook.');
    }
  };

  const handleStoryPhoto = async () => {
    setStoryBusy(true);
    setStatusMsg('Rendering Story photo…');
    try {
      const blob = await renderStoryStillBlob(rendered.canvas);
      const res = await shareOrDownloadBlob(blob, 'snaplet-story.png', 'Snaplet! Story');
      setStatusMsg(res === 'shared' ? 'Opened share sheet.' : res === 'cancelled' ? '' : 'Story photo saved (1080 × 1920).');
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : 'Could not render Story photo.');
    } finally {
      setStoryBusy(false);
    }
  };

  const handleStoryVideo = async () => {
    setStoryBusy(true);
    setStoryProgress(0);
    setStatusMsg('Rendering Story video — keep this screen open…');
    const task = renderStoryVideo(rendered.canvas, (p) => setStoryProgress(p));
    storyAbortRef.current = task.abort;
    try {
      const { blob, ext } = await task.promise;
      const res = await shareOrDownloadBlob(blob, `snaplet-story.${ext}`, 'Snaplet! Story Video');
      setStatusMsg(res === 'shared' ? 'Opened share sheet.' : res === 'cancelled' ? '' : `Story video saved (.${ext}).`);
    } catch (e) {
      if (e instanceof Error && e.message === 'Cancelled') {
        setStatusMsg('Video export cancelled.');
      } else {
        setStatusMsg(e instanceof Error ? e.message : 'Could not record Story video.');
      }
    } finally {
      storyAbortRef.current = null;
      setStoryBusy(false);
      setStoryProgress(0);
    }
  };

  const handleScrapbookStory = async () => {
    setStoryBusy(true);
    setStatusMsg('Creating Scrapbook Story…');
    try {
      await preloadScrapbookAssets(studioState);
      const storyState: ScrapbookState = { ...studioState, ratio: 'story' };
      const c = document.createElement('canvas');
      drawScrapbookCanvas(c, storyState, rendered.canvas, rendered.photoCanvases, false);
      const blob = await canvasToBlob(c, 'image/png');
      const res = await shareOrDownloadBlob(blob, 'snaplet-scrapbook-story.png', 'Snaplet! Scrapbook Story');
      setStatusMsg(res === 'shared' ? 'Opened share sheet.' : res === 'cancelled' ? '' : 'Scrapbook Story saved.');
    } catch {
      setStatusMsg('Could not create Scrapbook Story.');
    } finally {
      setStoryBusy(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="page-enter min-h-[100dvh] w-full max-w-[430px] mx-auto flex flex-col"
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))',
      }}
    >
      {/* Compact sticky mobile top bar */}
      <header className="sticky top-0 z-30 h-[52px] px-3 flex items-center justify-between bg-[#efe7d8]/92 backdrop-blur-md border-b border-[#d8cebe]">
        <button
          type="button"
          onClick={onBackToBooth}
          className="min-h-[44px] px-2 flex items-center gap-1.5 text-[14px] font-medium text-[#3b362e] active:opacity-65 whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Retake</span>
        </button>

        {logoUrl ? (
          <img src={logoUrl} alt="Snaplet!" className="h-[22px] w-auto object-contain" />
        ) : (
          <span className="font-display font-bold text-[17px] tracking-tight">Snaplet!</span>
        )}

        <button
          type="button"
          onClick={onRequestNewSession}
          className="min-h-[44px] px-2 text-[13px] font-medium text-[#5c554b] active:opacity-65 whitespace-nowrap shrink-0"
        >
          New session
        </button>
      </header>

      <div className="flex-1 px-3.5 pt-3.5 space-y-3.5">
        <div className="flex items-end justify-between px-0.5">
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight leading-tight text-[#24221e]">
              {tab === 'studio' ? 'A little extra magic.' : 'Your photos are ready.'}
            </h1>
            <p className="text-[12px] text-[#6c655a] mt-0.5">
              {layout.name} · {photos.length} photos · {FILTER_PRESETS[filterIndex]?.name}
            </p>
          </div>
          {tab === 'studio' && (
            <div className="flex items-center gap-1 bg-[#e9e0cf] rounded-full px-1 py-0.5">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setStudioZoom((z) => Math.max(0.8, Number((z - 0.15).toFixed(2))))}
                className="w-8 h-8 flex items-center justify-center rounded-full active:bg-white/60"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-medium tabular-nums min-w-[34px] text-center">
                {Math.round(studioZoom * 100)}%
              </span>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setStudioZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
                className="w-8 h-8 flex items-center justify-center rounded-full active:bg-white/60"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Segmented mode control (Edit / Scrapbook / Export) */}
        <div
          role="tablist"
          aria-label="Photo options"
          className="grid grid-cols-3 p-1 rounded-[14px] bg-[#e2d8c5] gap-1"
        >
          {[
            { id: 'edit' as const, label: 'Edit' },
            { id: 'studio' as const, label: 'Scrapbook' },
            { id: 'export' as const, label: 'Export' },
          ].map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(item.id);
                  triggerHaptic(6);
                }}
                className={`min-h-[42px] rounded-[10px] text-[13px] font-semibold transition-all ${
                  active
                    ? 'bg-[#fffdf8] text-[#24221f] shadow-[0_2px_6px_rgba(36,34,31,0.12)]'
                    : 'text-[#5b5449]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Dispenser Preview (visible on Edit & Export modes) */}
        {tab !== 'studio' && (
          <div className="metal-casing rounded-[20px] p-2.5 border border-[#b9b1a2]/80">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <button
                type="button"
                onClick={() => setLayoutSheetOpen(true)}
                className="min-h-[40px] px-3.5 rounded-full bg-[#f8f3ea] border border-[#c8beab] text-[12px] font-semibold text-[#2a251e] active:scale-95"
              >
                Change layout
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('export');
                  setStoryOpen(true);
                }}
                className="min-h-[40px] px-3.5 rounded-full bg-[#24221f] text-[#fffdf5] text-[12px] font-semibold flex items-center gap-1.5 active:scale-95"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share to Story
              </button>
            </div>

            {/* Recessed printer chute */}
            <div className="metal-recess rounded-[13px] overflow-hidden relative px-4 pt-3 pb-4 flex flex-col items-center">
              {/* Printer paper slot */}
              <div className="w-[82%] h-3 rounded-full bg-[#0f0c09] shadow-inner relative z-20" />
              {/* Zigzag cut strip lip */}
              <div className="relative w-full overflow-hidden flex justify-center -mt-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setPreviewOpen(true)}
                  aria-label="Enlarge photo preview"
                  className={`relative group block max-w-[230px] w-full focus:outline-none ${
                    printAnimated ? 'strip-printing' : '-translate-y-full opacity-0'
                  }`}
                >
                  <img
                    src={stripUrl}
                    alt="Your finished photo strip"
                    className="w-full h-auto block shadow-[0_14px_30px_rgba(0,0,0,0.48)]"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute bottom-2.5 right-2.5 w-9 h-9 rounded-full bg-black/55 backdrop-blur-sm text-white flex items-center justify-center shadow"
                  >
                    <Maximize2 className="w-4 h-4" />
                  </span>
                </button>
              </div>
              {/* Metallic bottom catch tray lip */}
              <div className="w-[90%] h-3 mt-2 rounded-b-[6px] bg-gradient-to-b from-[#6e675b] to-[#3f3a32] border-t border-white/20 zigzag-edge opacity-80" />
            </div>
          </div>
        )}

        {/* EDIT TAB PANEL */}
        {tab === 'edit' && (
          <div className="rounded-[18px] bg-[#fffdf8] border border-[#d6ccb9] p-4 space-y-4">
            {/* Horizontal filter rail */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[12px] font-semibold text-[#474137]">Film filter</span>
                <span className="text-[12px] text-[#6c655a]">{FILTER_PRESETS[filterIndex]?.name}</span>
              </div>
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {FILTER_PRESETS.map((p, idx) => {
                  const active = filterIndex === idx;
                  return (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => {
                        onChangeFilter(idx);
                        triggerHaptic(6);
                      }}
                      className={`min-h-[42px] px-3.5 rounded-full text-[13px] font-medium whitespace-nowrap shrink-0 transition-all ${
                        active
                          ? 'bg-[#24221f] text-[#fffdf5] shadow-sm'
                          : 'bg-[#f1e9da] text-[#3a352d]'
                      }`}
                    >
                      {p.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Finishing sliders */}
            <div className="space-y-2.5 pt-2 border-t border-[#e8dfd0]">
              <label className="block">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-medium text-[#3b362e]">Grunge</span>
                  <span className="text-[12px] text-[#6c655a] tabular-nums">{grunge}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={grunge}
                  onChange={(e) => onChangeGrunge(Number(e.target.value))}
                  className="snap-slider"
                />
              </label>

              <label className="block">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-medium text-[#3b362e]">Vignette</span>
                  <span className="text-[12px] text-[#6c655a] tabular-nums">{vignette}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={vignette}
                  onChange={(e) => onChangeVignette(Number(e.target.value))}
                  className="snap-slider"
                />
              </label>
            </div>

            {/* Paper colors */}
            <div className="pt-2 border-t border-[#e8dfd0]">
              <span className="block text-[12px] font-semibold text-[#474137] mb-2.5">Paper color</span>
              <div className="flex items-center justify-between gap-2">
                {PAPER_COLORS.map((swatch) => {
                  const active = paperColor.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      aria-label={`${swatch.name} paper`}
                      aria-pressed={active}
                      onClick={() => onChangePaperColor(swatch.hex)}
                      className={`w-10 h-10 rounded-full border-2 transition-transform active:scale-90 ${
                        active ? 'border-[#24221f] scale-110 shadow-md' : 'border-[#d0c5b1]'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Toggle switches */}
            <div className="divide-y divide-[#ede5d8] pt-1 border-t border-[#e8dfd0]">
              {[
                { label: 'Enhance tones', checked: enhance, onChange: onChangeEnhance },
                ...(filterIndex !== 1
                  ? [
                      {
                        label: 'Soft glow',
                        checked: softGlowEnabled,
                        onChange: (val: boolean) => onToggleSoftGlow(filterIndex, val),
                      },
                    ]
                  : []),
                { label: 'Date stamp', checked: showDate, onChange: onChangeShowDate },
                { label: 'Wordmark', checked: showLogo, onChange: onChangeShowLogo },
              ].map((row) => (
                <label
                  key={row.label}
                  className="min-h-[46px] flex items-center justify-between text-[14px] text-[#2e2a23] cursor-pointer"
                >
                  <span>{row.label}</span>
                  <input
                    type="checkbox"
                    checked={row.checked}
                    onChange={(e) => row.onChange(e.target.checked)}
                    className="w-5 h-5 accent-[#24221f]"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {/* SCRAPBOOK TAB PANEL */}
        {tab === 'studio' && (
          <ScrapbookStudio
            state={studioState}
            stripCanvas={rendered.canvas}
            photoCanvases={rendered.photoCanvases}
            canUndo={history.length > 0}
            canRedo={future.length > 0}
            zoom={studioZoom}
            onChange={updateStudio}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onResetCanvas={handleResetCanvas}
            onStatus={setStatusMsg}
          />
        )}

        {/* EXPORT TAB PANEL */}
        {tab === 'export' && (
          <div className="rounded-[18px] bg-[#fffdf8] border border-[#d6ccb9] p-4 space-y-2.5">
            <button
              type="button"
              onClick={handleSavePhotos}
              className="w-full min-h-[50px] rounded-full bg-[#24221f] text-[#fffdf5] font-semibold text-[15px] flex items-center justify-center gap-2 shadow-sm active:scale-[0.98]"
            >
              <Download className="w-4 h-4" />
              <span>Save photos</span>
            </button>

            <button
              type="button"
              onClick={() => setStoryOpen(true)}
              className="w-full min-h-[50px] rounded-full bg-[#f4ede0] border border-[#cfc4b0] text-[#24221e] font-semibold text-[15px] flex items-center justify-center gap-2 active:scale-[0.98]"
            >
              <Share2 className="w-4 h-4" />
              <span>Share to Story</span>
            </button>

            <div className="pt-2 border-t border-[#ece4d6]">
              <button
                type="button"
                onClick={() => setMoreExportsOpen((o) => !o)}
                aria-expanded={moreExportsOpen}
                className="w-full min-h-[44px] flex items-center justify-between text-[13px] font-medium text-[#5c554b] px-1"
              >
                <span>More export options</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${moreExportsOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {moreExportsOpen && (
                <div className="space-y-2 pt-2">
                  <button
                    type="button"
                    onClick={handleDownloadIndividualZip}
                    className="w-full min-h-[46px] rounded-[12px] bg-[#f4ede0] px-4 flex items-center justify-between text-[13px] font-medium text-[#2c2822] active:scale-[0.99]"
                  >
                    <span>Save individual photos (ZIP)</span>
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveScrapbookPng}
                    className="w-full min-h-[46px] rounded-[12px] bg-[#f4ede0] px-4 flex items-center justify-between text-[13px] font-medium text-[#2c2822] active:scale-[0.99]"
                  >
                    <span>Save scrapbook PNG</span>
                    <ImageIcon className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="w-full min-h-[46px] rounded-[12px] bg-[#f4ede0] px-4 flex items-center justify-between text-[13px] font-medium text-[#2c2822] active:scale-[0.99]"
                  >
                    <span>Print photo strip</span>
                    <Printer className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {statusMsg && (
          <p aria-live="polite" className="text-[12px] text-[#5e574c] text-center px-2 pt-1">
            {statusMsg}
          </p>
        )}
      </div>

      {/* Share to Story Bottom Sheet */}
      <BottomSheet
        open={storyOpen}
        onClose={() => {
          if (storyBusy) storyAbortRef.current?.();
          setStoryOpen(false);
        }}
        title="Share to Story"
      >
        <div className="space-y-3 pb-2">
          {!canShareStory && (
            <p className="text-[13px] text-[#6e5438] bg-[#f6ebd9] rounded-[12px] p-3 leading-snug">
              Dispenser Story animations work with single-column strips. Switch layout or use Scrapbook Story below.
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={!canShareStory || storyBusy}
              onClick={handleStoryPhoto}
              className="rounded-[16px] bg-[#ece3d2] p-2.5 flex flex-col items-center gap-2 disabled:opacity-45 active:scale-[0.98]"
            >
              <div className="w-full aspect-[9/16] max-h-[156px] rounded-[10px] overflow-hidden bg-[#2b2620] flex items-center justify-center">
                {storyPreviewUrl ? (
                  <img src={storyPreviewUrl} alt="Story photo preview" className="w-full h-full object-cover" />
                ) : (
                  <ImageIcon className="w-6 h-6 text-[#cfc5b3]" />
                )}
              </div>
              <span className="text-[13px] font-semibold">Story photo</span>
            </button>

            <button
              type="button"
              disabled={!canShareStory || storyBusy}
              onClick={handleStoryVideo}
              className="rounded-[16px] bg-[#ece3d2] p-2.5 flex flex-col items-center gap-2 disabled:opacity-45 active:scale-[0.98]"
            >
              <div className="relative w-full aspect-[9/16] max-h-[156px] rounded-[10px] overflow-hidden bg-[#2b2620] flex items-center justify-center">
                {storyPreviewUrl ? (
                  <img src={storyPreviewUrl} alt="Story video preview" className="w-full h-full object-cover" />
                ) : (
                  <Film className="w-6 h-6 text-[#cfc5b3]" />
                )}
                <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                  <Film className="w-6 h-6 text-white drop-shadow" />
                </span>
              </div>
              <span className="text-[13px] font-semibold">Story video</span>
            </button>
          </div>

          {storyBusy && storyProgress > 0 && (
            <div className="space-y-1.5">
              <div className="h-2 rounded-full bg-[#dfd5c4] overflow-hidden">
                <div
                  className="h-full bg-[#24221f] transition-all duration-100"
                  style={{ width: `${Math.round(storyProgress * 100)}%` }}
                />
              </div>
              <button
                type="button"
                onClick={() => storyAbortRef.current?.()}
                className="w-full min-h-[38px] text-[12px] font-medium text-[#8d2d23]"
              >
                Cancel video
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={storyBusy}
            onClick={handleScrapbookStory}
            className="w-full min-h-[48px] rounded-full bg-[#24221f] text-[#fffdf5] font-semibold text-[14px] flex items-center justify-center gap-2 disabled:opacity-50 active:scale-[0.98]"
          >
            <Download className="w-4 h-4" />
            <span>Scrapbook Story (1080 × 1920)</span>
          </button>
        </div>
      </BottomSheet>

      {/* Change Layout Bottom Sheet */}
      <BottomSheet
        open={layoutSheetOpen}
        onClose={() => setLayoutSheetOpen(false)}
        title="Change layout"
      >
        <p className="text-[13px] text-[#6c655a] mb-3">
          Keep your captured photos and reprint on a different paper layout.
        </p>
        <div className="grid grid-cols-2 gap-2.5 pb-2">
          {ENTRY_LAYOUT_ORDER.filter((id) => id !== 'custom').map((id) => {
            const preset = LAYOUT_PRESETS[id];
            const active = layout.id === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  onChangeLayout(id);
                  setLayoutSheetOpen(false);
                }}
                className={`rounded-[16px] p-3 flex flex-col items-center gap-2 transition-all ${
                  active ? 'bg-[#fffdf8] ring-2 ring-[#24221f]' : 'bg-[#ece3d2]'
                }`}
              >
                <MiniPaperPreview
                  layout={preset}
                  paperColor={defaultPaperForLayout(id)}
                  logoUrl={logoUrl}
                  maxWidth={56}
                  maxHeight={88}
                />
                <span className="text-[13px] font-semibold">{preset.name}</span>
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {/* Fullscreen Strip Lightbox Preview */}
      {previewOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/90 flex flex-col"
          style={{
            paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))',
            paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))',
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Enlarged photo strip preview"
        >
          <div className="flex items-center justify-between px-4 pb-2 text-[#fff8ec]">
            <div className="flex gap-1.5 bg-white/10 rounded-full p-1">
              <button
                type="button"
                onClick={() => setPreviewActualSize(false)}
                className={`px-3.5 min-h-[34px] rounded-full text-[12px] font-medium ${
                  !previewActualSize ? 'bg-white text-[#24221f]' : 'text-[#fff8ec]'
                }`}
              >
                Fit
              </button>
              <button
                type="button"
                onClick={() => setPreviewActualSize(true)}
                className={`px-3.5 min-h-[34px] rounded-full text-[12px] font-medium ${
                  previewActualSize ? 'bg-white text-[#24221f]' : 'text-[#fff8ec]'
                }`}
              >
                Actual size
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPreviewOpen(false)}
              aria-label="Close preview"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 overflow-auto p-4 flex items-center justify-center">
            <img
              src={stripUrl}
              alt="Enlarged photo strip"
              className={
                previewActualSize
                  ? 'max-w-none h-auto block shadow-2xl'
                  : 'max-w-full max-h-full object-contain block shadow-2xl'
              }
            />
          </div>
        </div>
      )}

      {/* Hidden printable image */}
      <img id="print-only-strip" src={stripUrl} alt="Printable photo strip" className="hidden" />
    </div>
  );
}
