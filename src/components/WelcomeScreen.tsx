import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { type CSSProperties, type TouchEvent, useRef, useState } from 'react';
import { unlockAudio } from '../lib/audio';
import { defaultPaperForLayout, ENTRY_LAYOUT_ORDER, LAYOUT_PRESETS } from '../lib/layouts';
import { LayoutId } from '../lib/types';
import { MiniPaperPreview } from './MiniPaperPreview';

interface WelcomeScreenProps {
  selectedLayoutId: LayoutId;
  logoUrl: string | null;
  onSelectAndEnter: (id: LayoutId) => void;
  onOpenAllLayouts: () => void;
}

export function WelcomeScreen({
  selectedLayoutId,
  logoUrl,
  onSelectAndEnter,
  onOpenAllLayouts,
}: WelcomeScreenProps) {
  const [curtainOpen, setCurtainOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(() =>
    Math.max(0, ENTRY_LAYOUT_ORDER.indexOf(selectedLayoutId))
  );
  const [zoomingIn, setZoomingIn] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const activeId = ENTRY_LAYOUT_ORDER[activeIndex];
  const activePreset = LAYOUT_PRESETS[activeId];

  const handleOpen = () => {
    unlockAudio();
    setCurtainOpen(true);
  };

  const stepCarousel = (delta: number) => {
    setActiveIndex((prev) => (prev + delta + ENTRY_LAYOUT_ORDER.length) % ENTRY_LAYOUT_ORDER.length);
  };

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (!curtainOpen) return;
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (!curtainOpen || touchStartX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(dx) > 36) {
      stepCarousel(dx < 0 ? 1 : -1);
    }
  };

  const handleConfirmLayout = () => {
    unlockAudio();
    if (activeId === 'custom') {
      onOpenAllLayouts();
      return;
    }
    setZoomingIn(true);
    setTimeout(() => {
      onSelectAndEnter(activeId);
    }, 360);
  };

  return (
    <div
      className="page-enter min-h-[100dvh] w-full max-w-[430px] mx-auto flex flex-col items-center justify-between px-4"
      style={{
        paddingTop: 'calc(18px + env(safe-area-inset-top, 0px))',
        paddingBottom: 'calc(20px + env(safe-area-inset-bottom, 0px))',
      }}
    >
      <div className="w-full flex-1 flex flex-col items-center justify-center">
        {/* Authentic brushed-aluminum entry machine with full-width signage */}
        <div
          className={`w-full transition-transform duration-300 ${
            zoomingIn ? 'scale-[1.06] opacity-90' : 'scale-100 opacity-100'
          }`}
        >
          {/* Full-width illuminated acrylic sign (edge-to-edge across entire frame) */}
          <h1 className="sign-glow acrylic-sign-frame m-0 z-20">
            <img
              src="/assets/images/landing-sign.jpg"
              alt="Snaplet!"
              className="w-full aspect-[856/234] block object-cover"
            />
          </h1>

          {/* Brushed metal booth body sitting directly beneath the full-width sign */}
          <div className="metal-casing w-full rounded-b-[18px] px-2.5 pt-2 pb-2.5 border-x border-b border-[#b9b1a2]/80 -mt-[2px]">
            {/* Full-width curtain doorway */}
            <div
              className="relative w-full booth-interior-bg rounded-[10px] overflow-hidden min-h-[416px] shadow-[inset_0_8px_22px_rgba(0,0,0,0.62),inset_0_0_0_1px_rgba(255,244,225,0.12)] flex flex-col"
              onTouchStart={(e) => {
                if (!curtainOpen) {
                  touchStartX.current = e.touches[0].clientX;
                  return;
                }
                handleTouchStart(e);
              }}
              onTouchEnd={(e) => {
                if (!curtainOpen) {
                  if (touchStartX.current === null) return;
                  const dx = e.changedTouches[0].clientX - touchStartX.current;
                  touchStartX.current = null;
                  if (dx < -24) handleOpen();
                  return;
                }
                handleTouchEnd(e);
              }}
            >
              {/* Inside-the-booth layout carousel (offset slightly right to clear gathered curtain) */}
              <div
                className={`flex-1 flex flex-col items-center justify-between pl-11 pr-4 pt-5 pb-4 text-[#f6ecda] transition-opacity duration-500 ${
                  curtainOpen ? 'opacity-100 delay-150' : 'opacity-0 pointer-events-none'
                }`}
              >
                <p className="text-[11px] font-medium tracking-[0.14em] text-[#dfd1ba] m-0">
                  Choose layout
                </p>

                <div className="relative w-full flex-1 flex items-center justify-center my-2">
                  <button
                    type="button"
                    onClick={() => stepCarousel(-1)}
                    aria-label="Previous layout"
                    className="absolute left-0 z-10 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-black/35 border border-[#e6d9c4]/25 text-[#f6ecda] active:scale-95"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={handleConfirmLayout}
                    className="flex items-center justify-center p-2 transition-transform duration-200 active:scale-95"
                    aria-label={`Select ${activePreset.name} layout`}
                  >
                    <MiniPaperPreview
                      layout={activePreset}
                      paperColor={defaultPaperForLayout(activeId)}
                      logoUrl={logoUrl}
                      maxWidth={112}
                      maxHeight={184}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => stepCarousel(1)}
                    aria-label="Next layout"
                    className="absolute right-0 z-10 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-black/35 border border-[#e6d9c4]/25 text-[#f6ecda] active:scale-95"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>

                <div className="text-center">
                  <div className="text-[17px] font-semibold leading-tight">{activePreset.name}</div>
                  <div className="text-[12px] text-[#d5c6ae] mt-0.5">{activePreset.desc}</div>
                </div>

                {/* Dots */}
                <div className="flex items-center justify-center gap-1.5 my-2.5" role="tablist" aria-label="Layout slides">
                  {ENTRY_LAYOUT_ORDER.map((id, idx) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={idx === activeIndex}
                      aria-label={LAYOUT_PRESETS[id].name}
                      onClick={() => setActiveIndex(idx)}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === activeIndex ? 'w-5 bg-[#fff3da]' : 'w-1.5 bg-[#a89882]'
                      }`}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleConfirmLayout}
                  className="w-full max-w-[230px] min-h-[46px] rounded-full bg-[#f5ecdb] text-[#2c251c] font-semibold text-[14px] flex items-center justify-center gap-1.5 shadow-[0_3px_10px_rgba(0,0,0,0.3)] active:scale-[0.98]"
                >
                  <span>{activeId === 'custom' ? 'Customize' : 'Enter booth'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              {/* 12-pleat accordion sliding velvet curtain */}
              <div
                aria-hidden="true"
                onClick={() => !curtainOpen && handleOpen()}
                className={`curtain-track cursor-pointer ${curtainOpen ? 'is-open' : ''}`}
              >
                {Array.from({ length: 12 }).map((_, fold) => (
                  <span
                    key={fold}
                    data-odd={fold % 2 === 1 ? 'true' : 'false'}
                    className="curtain-pleat"
                    style={
                      {
                        '--fold': fold,
                        backgroundPosition: `${(fold * 100) / 11}% 50%`,
                        transitionDelay: curtainOpen ? `${fold * 22}ms` : `${(11 - fold) * 18}ms`,
                      } as CSSProperties
                    }
                  />
                ))}
              </div>

              {/* Chrome curtain rod */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 right-0 h-2.5 bg-gradient-to-b from-[#d8d3c8] via-[#8d8578] to-[#4f493f] shadow-md z-10"
              />
            </div>

            {/* Base plinth */}
            <div className="mt-2 h-2.5 rounded-full bg-gradient-to-b from-[#b8b1a3] via-[#ded9ce] to-[#9b9487]" />
          </div>
        </div>

        {/* Clean action below the curtain */}
        <div className="mt-5 w-full flex flex-col items-center gap-2">
          {!curtainOpen && (
            <button
              type="button"
              onClick={handleOpen}
              className="w-full max-w-[260px] min-h-[50px] rounded-full bg-[#24221f] text-[#fffdf5] font-semibold text-[15px] flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(36,34,31,0.24)] active:scale-[0.97] transition-transform"
            >
              <span>Start now</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenAllLayouts}
            className="min-h-[44px] px-3 text-[13px] text-[#665f54] underline underline-offset-4 decoration-[#bfb3a0] active:text-[#24221e]"
          >
            Browse all layouts
          </button>
        </div>
      </div>

      <p className="text-[12px] text-[#6c655a] text-center m-0 pt-2">
        Your photos stay privately on your device.
      </p>
    </div>
  );
}
