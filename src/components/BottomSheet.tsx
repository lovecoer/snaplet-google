import { X } from 'lucide-react';
import { ReactNode, useEffect } from 'react';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  compact?: boolean;
}

export function BottomSheet({ open, onClose, title, children, compact = false }: BottomSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button
        type="button"
        className="backdrop-enter fixed inset-0 bg-black/45 backdrop-blur-[2px]"
        aria-label={`Close ${title}`}
        onClick={onClose}
      />
      <div
        className={`sheet-enter relative z-10 w-full max-w-[430px] rounded-t-[26px] bg-[#f7f2e8] text-[#24221e] shadow-[0_-10px_40px_rgba(24,18,12,0.28)] border-t border-white/70 flex flex-col ${
          compact ? 'max-h-[55dvh]' : 'max-h-[78dvh]'
        }`}
        style={{ paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-[#bfb5a2]" aria-hidden="true" />
        </div>
        <div className="flex items-center justify-between px-5 pb-3 pt-1 shrink-0 border-b border-[#e2d8c7]">
          <h2 className="text-[16px] font-semibold tracking-tight text-[#24221e]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="min-w-[40px] min-h-[40px] -mr-2 rounded-full flex items-center justify-center text-[#5c554b] active:bg-[#e7decd]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 pt-4 pb-2">{children}</div>
      </div>
    </div>
  );
}
