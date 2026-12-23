import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { unlockAudio } from '../lib/audio';
import { defaultPaperForLayout, ENTRY_LAYOUT_ORDER, LAYOUT_PRESETS } from '../lib/layouts';
import { LayoutId, PhotoLayout } from '../lib/types';
import { MiniPaperPreview } from './MiniPaperPreview';

interface LayoutsScreenProps {
  selectedId: LayoutId;
  customConfig: PhotoLayout;
  logoUrl: string | null;
  onSelectId: (id: LayoutId) => void;
  onUpdateCustom: (next: Partial<PhotoLayout>) => void;
  onBack: () => void;
  onEnter: () => void;
}

const RATIO_OPTIONS = [
  { label: 'Classic 4:3', value: 4 / 3 },
  { label: 'Wide 16:9', value: 16 / 9 },
  { label: 'Square 1:1', value: 1 },
  { label: 'Tall 3:4', value: 3 / 4 },
];

export function LayoutsScreen({
  selectedId,
  customConfig,
  logoUrl,
  onSelectId,
  onUpdateCustom,
  onBack,
  onEnter,
}: LayoutsScreenProps) {
  return (
    <div
      className="page-enter min-h-[100dvh] w-full max-w-[430px] mx-auto flex flex-col"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      {/* Compact single-row mobile top bar */}
      <header className="sticky top-0 z-20 h-[56px] px-3 flex items-center justify-between bg-[#efe7d8]/90 backdrop-blur-md border-b border-[#d8cebe]">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-2 flex items-center gap-1.5 text-[14px] font-medium text-[#3b362e] active:opacity-65 whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        {logoUrl ? (
          <img src={logoUrl} alt="Snaplet!" className="h-[22px] w-auto object-contain" />
        ) : (
          <span className="font-display font-bold text-[17px] tracking-tight">Snaplet!</span>
        )}

        <div className="min-w-[68px]" aria-hidden="true" />
      </header>

      {/* Scrollable layout grid */}
      <div className="flex-1 px-4 pt-5 pb-28">
        <h1 className="text-[28px] font-semibold tracking-tight leading-[1.15] text-[#24221e]">
          Select layout.
        </h1>
        <p className="text-[14px] text-[#6c655a] mt-1">
          Pick the paper strip you want to take home.
        </p>

        <div
          role="radiogroup"
          aria-label="Photo layout"
          className="grid grid-cols-2 gap-3 mt-5"
        >
          {ENTRY_LAYOUT_ORDER.map((id) => {
            const preset = id === 'custom' ? customConfig : LAYOUT_PRESETS[id];
            const active = selectedId === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  unlockAudio();
                  onSelectId(id);
                }}
                className={`relative rounded-[18px] p-3.5 flex flex-col items-center justify-between text-center transition-all active:scale-[0.98] ${
                  id === 'custom' ? 'col-span-2 flex-row gap-4 text-left px-4 py-3.5' : 'min-h-[196px]'
                } ${
                  active
                    ? 'bg-[#fffdf8] ring-2 ring-[#24221f] shadow-[0_10px_24px_rgba(36,34,31,0.12)]'
                    : 'bg-[#f6f0e4]/85 border border-[#d6ccb9]'
                }`}
              >
                {active && (
                  <span
                    className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-[#24221f] text-[#fffdf5] flex items-center justify-center"
                    aria-hidden="true"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </span>
                )}

                <div className="flex items-center justify-center py-1">
                  <MiniPaperPreview
                    layout={preset}
                    paperColor={defaultPaperForLayout(id)}
                    logoUrl={logoUrl}
                    maxWidth={id === 'custom' ? 54 : 74}
                    maxHeight={id === 'custom' ? 86 : 112}
                  />
                </div>

                <div className={id === 'custom' ? 'flex-1 pr-6' : 'mt-2.5'}>
                  <div className="text-[15px] font-semibold text-[#24221e]">{preset.name}</div>
                  <div className="text-[12px] text-[#6c655a] mt-0.5 leading-snug">
                    {id === 'custom'
                      ? `${customConfig.count} photos · ${customConfig.cols} col`
                      : preset.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Custom layout editor — 16px controls so iOS Safari never auto-zooms */}
        {selectedId === 'custom' && (
          <div className="mt-4 rounded-[18px] bg-[#fffdf8] border border-[#d6ccb9] p-4 space-y-3.5">
            <h2 className="text-[14px] font-semibold text-[#24221e]">Custom paper setup</h2>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5 text-[12px] font-medium text-[#5e574c]">
                Photos
                <select
                  value={customConfig.count}
                  onChange={(e) => onUpdateCustom({ count: Number(e.target.value) })}
                  className="min-h-[44px] rounded-[12px] bg-[#f4eee2] border border-[#d4cab9] px-3 text-[16px] text-[#24221e]"
                >
                  {[2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n} photos
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5 text-[12px] font-medium text-[#5e574c]">
                Columns
                <select
                  value={customConfig.cols}
                  onChange={(e) => onUpdateCustom({ cols: Number(e.target.value) })}
                  className="min-h-[44px] rounded-[12px] bg-[#f4eee2] border border-[#d4cab9] px-3 text-[16px] text-[#24221e]"
                >
                  <option value={1}>1 column</option>
                  <option value={2}>2 columns</option>
                </select>
              </label>
            </div>

            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-[#5e574c]">
              Photo shape
              <select
                value={String(customConfig.ratio)}
                onChange={(e) => onUpdateCustom({ ratio: Number(e.target.value) })}
                className="min-h-[44px] rounded-[12px] bg-[#f4eee2] border border-[#d4cab9] px-3 text-[16px] text-[#24221e]"
              >
                {RATIO_OPTIONS.map((opt) => (
                  <option key={opt.label} value={String(opt.value)}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>

      {/* Thumb-zone sticky CTA bar */}
      <div
        className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] px-4 pt-3 bg-gradient-to-t from-[#e2d7c5] via-[#e8dfcf]/95 to-transparent"
        style={{ paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}
      >
        <button
          type="button"
          onClick={() => {
            unlockAudio();
            onEnter();
          }}
          className="w-full min-h-[52px] rounded-full bg-[#24221f] text-[#fffdf5] font-semibold text-[15px] flex items-center justify-center gap-2 shadow-[0_8px_22px_rgba(36,34,31,0.28)] active:scale-[0.98] transition-transform"
        >
          <span>Enter booth</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
