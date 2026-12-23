import { LayoutId, PaperColorOption, PhotoLayout, StripGeometry } from './types';

export const STRIP_MARGIN = 24;

export const LAYOUT_PRESETS: Record<LayoutId, PhotoLayout> = {
  vintage: {
    id: 'vintage',
    name: 'Vintage',
    desc: 'Near-borderless 4:3',
    cols: 1,
    ratio: 4 / 3,
    count: 4,
    margin: 8,
  },
  regular: {
    id: 'regular',
    name: 'Regular',
    desc: '4:3 four-cut strip',
    cols: 1,
    ratio: 4 / 3,
    count: 4,
  },
  tall: {
    id: 'tall',
    name: 'Tall',
    desc: '3:4 portrait strip',
    cols: 1,
    ratio: 3 / 4,
    count: 4,
  },
  classic: {
    id: 'classic',
    name: 'Classic',
    desc: '2 × 2 photo grid',
    cols: 2,
    ratio: 4 / 3,
    count: 4,
  },
  custom: {
    id: 'custom',
    name: 'Custom',
    desc: 'Make it your own',
    cols: 1,
    ratio: 4 / 3,
    count: 4,
  },
};

export const ENTRY_LAYOUT_ORDER: LayoutId[] = ['vintage', 'regular', 'tall', 'classic', 'custom'];

export const PAPER_COLORS: PaperColorOption[] = [
  { name: 'Ivory', hex: '#fffdf5' },
  { name: 'White', hex: '#ffffff' },
  { name: 'Warm Black', hex: '#17110D', isDark: true },
  { name: 'Blush', hex: '#f0d5d5' },
  { name: 'Sage', hex: '#dce2d1' },
  { name: 'Blue', hex: '#dbe3ee' },
];

export function defaultPaperForLayout(id: LayoutId): string {
  return id === 'vintage' ? '#17110D' : '#fffdf5';
}

export function isDarkHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 110;
}

export function computeStripGeometry(
  layout: Pick<PhotoLayout, 'cols' | 'ratio' | 'margin'>,
  count: number,
  options: { logo?: boolean; date?: boolean; logoRatio?: number } = {}
): StripGeometry {
  const { logo = true, date = false, logoRatio = 213 / 625 } = options;
  const safeCount = Math.max(1, Math.floor(count));
  const cols = Math.min(Math.max(1, Math.floor(layout.cols)), safeCount);
  const rows = Math.ceil(safeCount / cols);
  const width = cols === 1 ? 760 : 1600;
  const gap = layout.margin ?? STRIP_MARGIN;
  const frameW = (width - (cols + 1) * gap) / cols;
  const frameH = Math.round(frameW / layout.ratio);

  const frames = Array.from({ length: safeCount }, (_, i) => {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const inRow = Math.min(cols, safeCount - row * cols);
    return {
      x: gap + col * (frameW + gap) + ((cols - inRow) * (frameW + gap)) / 2,
      y: gap + row * (frameH + gap),
      w: frameW,
      h: frameH,
    };
  });

  const photoBottom = gap + rows * frameH + (rows - 1) * gap;
  const logoW = Math.round(frameW * 0.35);
  const logoH = Math.round(logoW * logoRatio);
  const dateSize = 25;
  const dateH = 30;
  const logoDateGap = 8;
  const groupH = (logo ? logoH : 0) + (date ? dateH : 0) + (logo && date ? logoDateGap : 0);
  const footerH = Math.max(3 * gap, groupH + 108);
  const height = photoBottom + footerH;
  const groupTop = photoBottom + (footerH - groupH) / 2;

  return {
    width,
    height,
    cols,
    rows,
    gap,
    frameW,
    frameH,
    frames,
    photoBottom,
    footerH,
    logo: logo ? { x: (width - logoW) / 2, y: groupTop, w: logoW, h: logoH } : null,
    date: date
      ? { x: width / 2, y: groupTop + (logo ? logoH + logoDateGap : 0) + dateH / 2, size: dateSize }
      : null,
  };
}
