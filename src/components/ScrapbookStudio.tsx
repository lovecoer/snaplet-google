import {
  Copy,
  Download,
  Frame,
  Image as ImageIcon,
  Layers,
  Minus,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Shuffle,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Upload,
} from 'lucide-react';
import { ChangeEvent, PointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import { triggerHaptic } from '../lib/audio';
import {
  drawScrapbookCanvas,
  getScrapbookDimensions,
  hitTestScrapbookItem,
  loadPaperAsset,
  loadStickerAsset,
  makePrintsForArrangement,
  MIN_STICKER_SCALE,
  preloadScrapbookAssets,
  scatterStickersAround,
  SCRAPBOOK_PAPERS,
  STICKER_PACKS,
} from '../lib/scrapbookEngine';
import { canvasToBlob, shareOrDownloadBlob } from '../lib/shareExport';
import { ScrapbookItem, ScrapbookRatio, ScrapbookState, ScrapbookTool } from '../lib/types';

interface ScrapbookStudioProps {
  state: ScrapbookState;
  stripCanvas: HTMLCanvasElement;
  photoCanvases: HTMLCanvasElement[];
  canUndo: boolean;
  canRedo: boolean;
  zoom: number;
  onChange: (next: ScrapbookState, recordHistory?: boolean) => void;
  onUndo: () => void;
  onRedo: () => void;
  onResetCanvas: () => void;
  onStatus: (msg: string) => void;
}

const RATIO_OPTIONS: Array<{ id: ScrapbookRatio; label: string; size: string }> = [
  { id: 'strip', label: 'Original', size: 'Strip' },
  { id: 'square', label: 'Square', size: '1080²' },
  { id: 'portrait', label: 'Portrait', size: '4:5' },
  { id: 'story', label: 'Story', size: '9:16' },
];

const INK_SWATCHES = ['#fff8e8', '#24221e', '#96252e', '#d6b478', '#dbe3ee'];

interface DragState {
  itemId: string;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  moved: boolean;
}

interface PinchState {
  itemId: string;
  startDist: number;
  startAngle: number;
  origScale: number;
  origRotation: number;
}

export function ScrapbookStudio({
  state,
  stripCanvas,
  photoCanvases,
  canUndo,
  canRedo,
  zoom,
  onChange,
  onUndo,
  onRedo,
  onResetCanvas,
  onStatus,
}: ScrapbookStudioProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const activePointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragRef = useRef<DragState | null>(null);
  const pinchRef = useRef<PinchState | null>(null);
  const stateRef = useRef<ScrapbookState>(state);
  stateRef.current = state;

  const [tool, setTool] = useState<ScrapbookTool>('canvas');
  const [noteDraft, setNoteDraft] = useState('');
  const [noteFont, setNoteFont] = useState<'sans' | 'serif' | 'mono'>('sans');
  const [assetReadyTick, setAssetReadyTick] = useState(0);
  const [exporting, setExporting] = useState(false);

  // Preload active paper & sticker assets whenever state changes
  useEffect(() => {
    let alive = true;
    void preloadScrapbookAssets(state).then(() => {
      if (alive) setAssetReadyTick((t) => t + 1);
    });
    return () => {
      alive = false;
    };
  }, [state]);

  // Render preview canvas with selection overlay
  const redraw = useCallback(() => {
    if (!canvasRef.current) return;
    drawScrapbookCanvas(canvasRef.current, state, stripCanvas, photoCanvases, true);
  }, [state, stripCanvas, photoCanvases]);

  useEffect(() => {
    redraw();
  }, [redraw, assetReadyTick]);

  const getNormalizedCoords = (clientX: number, clientY: number) => {
    const el = canvasRef.current;
    if (!el) return { x: 0.5, y: 0.5 };
    const r = el.getBoundingClientRect();
    return {
      x: (clientX - r.left) / Math.max(1, r.width),
      y: (clientY - r.top) / Math.max(1, r.height),
    };
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const el = canvasRef.current;
    if (!el) return;
    el.setPointerCapture(e.pointerId);
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const pts = Array.from(activePointers.current.values());
    if (pts.length === 2 && stateRef.current.selected) {
      const sel = stateRef.current.items.find((i) => i.id === stateRef.current.selected);
      if (sel) {
        dragRef.current = null;
        const dx = pts[1].x - pts[0].x;
        const dy = pts[1].y - pts[0].y;
        pinchRef.current = {
          itemId: sel.id,
          startDist: Math.max(12, Math.hypot(dx, dy)),
          startAngle: Math.atan2(dy, dx),
          origScale: sel.scale,
          origRotation: sel.angle || 0,
        };
      }
      return;
    }

    const pos = getNormalizedCoords(e.clientX, e.clientY);
    const hit = hitTestScrapbookItem(stateRef.current, stripCanvas, photoCanvases, pos.x, pos.y);
    if (hit) {
      onChange({ ...stateRef.current, selected: hit.id }, false);
      dragRef.current = {
        itemId: hit.id,
        startX: pos.x,
        startY: pos.y,
        origX: hit.x,
        origY: hit.y,
        moved: false,
      };
      triggerHaptic(6);
    } else if (stateRef.current.selected) {
      onChange({ ...stateRef.current, selected: null }, false);
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!activePointers.current.has(e.pointerId)) return;
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const pts = Array.from(activePointers.current.values());
    if (pts.length === 2 && pinchRef.current) {
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      const dist = Math.max(12, Math.hypot(dx, dy));
      const ang = Math.atan2(dy, dx);
      const p = pinchRef.current;
      const nextScale = p.origScale * (dist / p.startDist);
      const deltaDeg = ((ang - p.startAngle) * 180) / Math.PI;
      const items = stateRef.current.items.map((item) => {
        if (item.id !== p.itemId) return item;
        const minS = item.kind === 'sticker' ? MIN_STICKER_SCALE : 0.1;
        return {
          ...item,
          scale: Math.min(1.6, Math.max(minS, nextScale)),
          angle: Math.round(p.origRotation + deltaDeg),
        };
      });
      onChange({ ...stateRef.current, items }, false);
      return;
    }

    if (dragRef.current) {
      const pos = getNormalizedCoords(e.clientX, e.clientY);
      const d = dragRef.current;
      const nx = Math.min(0.96, Math.max(0.04, d.origX + (pos.x - d.startX)));
      const ny = Math.min(0.96, Math.max(0.04, d.origY + (pos.y - d.startY)));
      if (Math.hypot(pos.x - d.startX, pos.y - d.startY) > 0.004) d.moved = true;
      const items = stateRef.current.items.map((item) =>
        item.id === d.itemId ? { ...item, x: nx, y: ny } : item
      );
      onChange({ ...stateRef.current, items }, false);
    }
  };

  const handlePointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    activePointers.current.delete(e.pointerId);
    if (pinchRef.current && activePointers.current.size < 2) {
      pinchRef.current = null;
      onChange({ ...stateRef.current }, true);
    }
    if (dragRef.current) {
      const wasMoved = dragRef.current.moved;
      dragRef.current = null;
      if (wasMoved) {
        onChange({ ...stateRef.current }, true);
      }
    }
  };

  const selectedItem = state.items.find((i) => i.id === state.selected) || null;

  const updateSelected = (patch: Partial<ScrapbookItem>) => {
    if (!selectedItem) return;
    const minS = selectedItem.kind === 'sticker' ? MIN_STICKER_SCALE : 0.08;
    const items = state.items.map((item) => {
      if (item.id !== selectedItem.id) return item;
      const merged = { ...item, ...patch };
      merged.scale = Math.min(1.6, Math.max(minS, merged.scale));
      return merged;
    });
    onChange({ ...state, items }, true);
  };

  const duplicateSelected = () => {
    if (!selectedItem) return;
    const copy: ScrapbookItem = {
      ...selectedItem,
      id: `${selectedItem.kind}-${Date.now()}`,
      x: Math.min(0.9, selectedItem.x + 0.06),
      y: Math.min(0.9, selectedItem.y + 0.06),
    };
    onChange({ ...state, items: [...state.items, copy], selected: copy.id }, true);
  };

  const deleteSelected = () => {
    if (!selectedItem) return;
    onChange(
      { ...state, items: state.items.filter((i) => i.id !== selectedItem.id), selected: null },
      true
    );
  };

  const preloadPacks = async (packIds: string[]) => {
    const ids = STICKER_PACKS.filter((p) => packIds.includes(p.id)).flatMap((p) =>
      p.items.map((item) => item.id)
    );
    await Promise.all(ids.map((id) => loadStickerAsset(id)));
  };

  const handleTogglePack = async (packId: string) => {
    const isOn = state.packs.includes(packId);
    const nextPacks = isOn
      ? state.packs.filter((id) => id !== packId)
      : [...state.packs, packId];
    await preloadPacks(nextPacks);
    const nextItems = scatterStickersAround(nextPacks, state.items);
    onChange({ ...state, packs: nextPacks, items: nextItems, selected: null }, true);
    triggerHaptic(12);
  };

  const handleShuffleStickers = async () => {
    const nextPacks = state.packs.length > 0 ? state.packs : [STICKER_PACKS[0].id];
    await preloadPacks(nextPacks);
    const nextItems = scatterStickersAround(nextPacks, state.items);
    onChange({ ...state, packs: nextPacks, items: nextItems, selected: null }, true);
    triggerHaptic(14);
  };

  const handleClearStickers = () => {
    const nextItems = state.items.filter((i) => i.kind !== 'sticker');
    onChange({ ...state, packs: [], items: nextItems, selected: null }, true);
  };

  const handleAddNote = () => {
    const text = noteDraft.trim();
    if (!text) return;
    const newItem: ScrapbookItem = {
      id: `txt-${Date.now()}`,
      kind: 'text',
      text,
      font: noteFont,
      color: state.ink,
      x: 0.5,
      y: 0.86,
      scale: 0.065,
      angle: 0,
    };
    onChange({ ...state, items: [...state.items, newItem], selected: newItem.id }, true);
    setNoteDraft('');
    triggerHaptic(10);
  };

  const handleRatioChange = (ratio: ScrapbookRatio) => {
    const nonPrints = state.items.filter((i) => i.kind !== 'print');
    const prints = makePrintsForArrangement(ratio, state.arrangement, photoCanvases.length);
    onChange({ ...state, ratio, items: [...prints, ...nonPrints], selected: null }, true);
  };

  const handleArrangementChange = (arrangement: 'strip' | 'split') => {
    if (state.ratio === 'strip') return;
    const nonPrints = state.items.filter((i) => i.kind !== 'print');
    const prints = makePrintsForArrangement(state.ratio, arrangement, photoCanvases.length);
    onChange({ ...state, arrangement, items: [...prints, ...nonPrints], selected: null }, true);
  };

  const handlePaperUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    void loadPaperAsset('custom', url).then(() => {
      onChange({ ...state, paper: 'custom', customPaperUrl: url }, true);
    });
  };

  const handleDownloadScrapbook = async () => {
    setExporting(true);
    onStatus('Saving scrapbook…');
    try {
      await preloadScrapbookAssets(state);
      const out = document.createElement('canvas');
      drawScrapbookCanvas(out, state, stripCanvas, photoCanvases, false);
      const blob = await canvasToBlob(out, 'image/png');
      const res = await shareOrDownloadBlob(blob, `snaplet-scrapbook-${state.ratio}.png`, 'Snaplet! Scrapbook');
      onStatus(res === 'shared' ? 'Opened share sheet.' : res === 'cancelled' ? '' : 'Scrapbook image saved.');
    } catch {
      onStatus('Could not save scrapbook image.');
    } finally {
      setExporting(false);
    }
  };

  const [cw, ch] = getScrapbookDimensions(state, stripCanvas);

  return (
    <div className="space-y-3">
      {/* Touch-first interactive canvas stage */}
      <div className="relative rounded-[16px] metal-recess p-2.5 overflow-hidden flex items-center justify-center min-h-[290px]">
        <div
          className="overflow-auto flex items-center justify-center w-full"
          style={{ maxHeight: '46dvh' }}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            aria-label="Scrapbook canvas. Drag items to move, or pinch with two fingers to resize and rotate."
            className="block rounded-[4px] shadow-[0_14px_30px_rgba(0,0,0,0.45)] touch-none"
            style={{
              maxHeight: `${42 * zoom}dvh`,
              maxWidth: `${100 * zoom}%`,
              width: 'auto',
              height: 'auto',
              aspectRatio: `${cw} / ${ch}`,
            }}
          />
        </div>
      </div>

      {/* Contextual transform bar for mobile thumbs when any object is selected */}
      {selectedItem && (
        <div className="rounded-[14px] bg-[#24221f] text-[#fff8ec] p-1.5 flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => updateSelected({ scale: selectedItem.scale - 0.03 })}
            aria-label="Shrink item"
            className="min-w-[40px] min-h-[40px] rounded-[10px] flex items-center justify-center active:bg-white/15"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => updateSelected({ scale: selectedItem.scale + 0.03 })}
            aria-label="Enlarge item"
            className="min-w-[40px] min-h-[40px] rounded-[10px] flex items-center justify-center active:bg-white/15"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => updateSelected({ angle: (selectedItem.angle || 0) - 15 })}
            aria-label="Rotate left 15 degrees"
            className="min-w-[40px] min-h-[40px] rounded-[10px] flex items-center justify-center active:bg-white/15"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => updateSelected({ angle: (selectedItem.angle || 0) + 15 })}
            aria-label="Rotate right 15 degrees"
            className="min-w-[40px] min-h-[40px] rounded-[10px] flex items-center justify-center active:bg-white/15"
          >
            <RotateCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={duplicateSelected}
            aria-label="Duplicate item"
            className="min-w-[40px] min-h-[40px] rounded-[10px] flex items-center justify-center active:bg-white/15"
          >
            <Copy className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={deleteSelected}
            aria-label="Delete item"
            className="min-w-[40px] min-h-[40px] rounded-[10px] flex items-center justify-center text-[#f49d92] active:bg-white/15"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Compact Scrapbook Controls Card */}
      <div className="rounded-[18px] bg-[#fffdf8] border border-[#d6ccb9] p-3 space-y-3">
        {/* 5-button tool dock */}
        <nav aria-label="Scrapbook tools" className="grid grid-cols-5 gap-1 p-1 rounded-[12px] bg-[#efe7d8]">
          {[
            { id: 'canvas' as const, label: 'Canvas', icon: Frame },
            { id: 'paper' as const, label: 'Paper', icon: ImageIcon },
            { id: 'prints' as const, label: 'Prints', icon: Layers },
            { id: 'stickers' as const, label: 'Stickers', icon: Sparkles },
            { id: 'text' as const, label: 'Text', icon: Type },
          ].map(({ id, label, icon: Icon }) => {
            const active = tool === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTool(id)}
                className={`min-h-[48px] rounded-[9px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                  active ? 'bg-[#24221f] text-[#fffdf5] shadow-sm' : 'text-[#5a5348]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Tool content */}
        {tool === 'canvas' && (
          <div className="grid grid-cols-4 gap-2">
            {RATIO_OPTIONS.map((opt) => {
              const active = state.ratio === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleRatioChange(opt.id)}
                  className={`min-h-[52px] rounded-[12px] px-2 py-2 flex flex-col items-center justify-center text-center transition-all ${
                    active ? 'bg-[#24221f] text-[#fffdf5]' : 'bg-[#f3ece0] text-[#3a352d]'
                  }`}
                >
                  <span className="text-[12px] font-semibold leading-tight">{opt.label}</span>
                  <span className={`text-[10px] mt-0.5 tabular-nums ${active ? 'text-[#d7ccb8]' : 'text-[#6e665a]'}`}>
                    {opt.size}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {tool === 'paper' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              {SCRAPBOOK_PAPERS.map((p) => {
                const active = state.paper === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onChange({ ...state, paper: p.id }, true)}
                    className={`rounded-[12px] p-1.5 flex flex-col items-center gap-1 border transition-all ${
                      active ? 'border-[#24221f] ring-1 ring-[#24221f] bg-[#f7f2e8]' : 'border-transparent bg-[#f3ece0]'
                    }`}
                  >
                    <span
                      className="w-full h-11 rounded-[8px] bg-cover bg-center block"
                      style={{ backgroundImage: `url(/assets/papers/${p.id}.jpg)`, backgroundColor: p.color }}
                    />
                    <span className="text-[11px] font-medium text-[#2c2822] truncate w-full text-center">
                      {p.name}
                    </span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="w-full min-h-[44px] rounded-[12px] bg-[#f3ece0] text-[#353028] text-[13px] font-medium flex items-center justify-center gap-2 active:scale-[0.99]"
            >
              <Upload className="w-4 h-4" />
              Upload background photo
            </button>
            <input ref={uploadInputRef} type="file" accept="image/*" hidden onChange={handlePaperUpload} />
          </div>
        )}

        {tool === 'prints' && (
          <div className="space-y-2.5">
            {state.ratio === 'strip' ? (
              <p className="text-[12px] text-[#6c655a] py-2 text-center">
                Switch Canvas to Square, Portrait, or Story to move or split individual prints.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'strip' as const, label: 'Whole strip' },
                    { id: 'split' as const, label: 'Split photos' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleArrangementChange(opt.id)}
                      className={`min-h-[44px] rounded-[12px] text-[13px] font-semibold ${
                        state.arrangement === opt.id
                          ? 'bg-[#24221f] text-[#fffdf5]'
                          : 'bg-[#f3ece0] text-[#3a352d]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'none' as const, label: 'No frame' },
                    { id: 'thin' as const, label: 'Thin edge' },
                    { id: 'polaroid' as const, label: 'Instant' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChange({ ...state, border: opt.id }, true)}
                      className={`min-h-[40px] rounded-[10px] text-[12px] font-medium ${
                        state.border === opt.id
                          ? 'bg-[#24221f] text-[#fffdf5]'
                          : 'bg-[#f3ece0] text-[#3a352d]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {tool === 'stickers' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              {STICKER_PACKS.map((p) => {
                const active = state.packs.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => void handleTogglePack(p.id)}
                    className={`min-h-[44px] rounded-[12px] text-[13px] font-semibold transition-all active:scale-[0.97] ${
                      active
                        ? 'bg-[#24221f] text-[#fffdf5] shadow-sm'
                        : 'bg-[#f3ece0] text-[#3a352d]'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleShuffleStickers()}
                className="flex-1 min-h-[44px] rounded-[12px] bg-[#24221f] text-[#fffdf5] text-[13px] font-semibold flex items-center justify-center gap-2 active:scale-[0.98]"
              >
                <Shuffle className="w-4 h-4" />
                <span>{state.packs.length > 0 ? 'Shuffle placement' : 'Add & scatter'}</span>
              </button>
              {state.items.some((i) => i.kind === 'sticker') && (
                <button
                  type="button"
                  onClick={handleClearStickers}
                  className="min-h-[44px] px-4 rounded-[12px] bg-[#f3ece0] text-[#5e574c] text-[13px] font-medium active:scale-[0.98]"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}

        {tool === 'text' && (
          <div className="space-y-2.5">
            <div className="flex gap-2">
              <input
                type="text"
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddNote()}
                placeholder="Write a short note…"
                maxLength={40}
                className="flex-1 min-h-[44px] rounded-[12px] bg-[#f3ece0] border border-[#d4cab9] px-3 text-[16px] text-[#24221e] placeholder:text-[#8c8376]"
              />
              <button
                type="button"
                onClick={handleAddNote}
                disabled={!noteDraft.trim()}
                className="min-h-[44px] px-4 rounded-[12px] bg-[#24221f] text-[#fffdf5] font-semibold text-[13px] disabled:opacity-45"
              >
                Add
              </button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {INK_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Ink color ${hex}`}
                    onClick={() => {
                      onChange({ ...state, ink: hex }, false);
                      if (selectedItem?.kind === 'text') updateSelected({ color: hex });
                    }}
                    className={`w-7 h-7 rounded-full border-2 ${
                      state.ink === hex ? 'border-[#24221f] scale-110' : 'border-[#d4cab9]'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <div className="flex gap-1 p-0.5 rounded-[9px] bg-[#f3ece0]">
                {(['sans', 'serif', 'mono'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => {
                      setNoteFont(f);
                      if (selectedItem?.kind === 'text') updateSelected({ font: f });
                    }}
                    className={`px-2.5 min-h-[32px] rounded-[7px] text-[11px] font-medium capitalize ${
                      noteFont === f ? 'bg-white text-[#24221f] shadow-sm' : 'text-[#5e574c]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Undo / Redo / Reset row */}
        <div className="flex items-center justify-between pt-2 border-t border-[#e8dfd0]">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              className="min-h-[38px] px-2.5 rounded-full flex items-center gap-1 text-[12px] font-medium text-[#3b362e] disabled:opacity-35 active:bg-[#efe7d8]"
            >
              <Undo2 className="w-4 h-4" />
              Undo
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              className="min-h-[38px] px-2.5 rounded-full flex items-center gap-1 text-[12px] font-medium text-[#3b362e] disabled:opacity-35 active:bg-[#efe7d8]"
            >
              <Redo2 className="w-4 h-4" />
              Redo
            </button>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[#7a7265] tabular-nums">
              {cw} × {ch}
            </span>
            <button
              type="button"
              onClick={onResetCanvas}
              className="text-[12px] font-medium text-[#7b5d3b] min-h-[36px] px-2 active:opacity-65"
            >
              Reset
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDownloadScrapbook}
          disabled={exporting}
          className="w-full min-h-[48px] rounded-full bg-[#24221f] text-[#fffdf5] font-semibold text-[14px] flex items-center justify-center gap-2 active:scale-[0.98]"
        >
          <Download className="w-4 h-4" />
          <span>{exporting ? 'Preparing image…' : 'Save scrapbook image'}</span>
        </button>
      </div>
    </div>
  );
}
