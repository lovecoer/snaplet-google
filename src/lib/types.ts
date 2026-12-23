export type PageRoute = 'welcome' | 'layouts' | 'booth' | 'result';

export type LayoutId = 'vintage' | 'regular' | 'tall' | 'classic' | 'custom';

export interface PhotoLayout {
  id: LayoutId;
  name: string;
  desc: string;
  cols: number;
  ratio: number; // width / height
  count: number;
  margin?: number;
}

export interface PaperColorOption {
  name: string;
  hex: string;
  isDark?: boolean;
}

export interface StripGeometry {
  width: number;
  height: number;
  cols: number;
  rows: number;
  gap: number;
  frameW: number;
  frameH: number;
  frames: Array<{ x: number; y: number; w: number; h: number }>;
  photoBottom: number;
  footerH: number;
  logo: { x: number; y: number; w: number; h: number } | null;
  date: { x: number; y: number; size: number } | null;
}

export interface BackdropPreset {
  id: string;
  name: string;
  rgb: [number, number, number] | null;
  swatch: string;
}

export type BackgroundMode = 'original' | 'blur' | 'curtain' | 'upload';

export interface FilterPreset {
  name: string;
  desc: string;
  sat: number;
  curve: Array<[number, number]>;
  shadow: [number, number, number];
  light: [number, number, number];
  grain: number;
  vignette: number;
  lut: Float32Array;
}

export type ResultTab = 'edit' | 'studio' | 'export';

export type ScrapbookRatio = 'strip' | 'square' | 'portrait' | 'story';

export type ScrapbookArrangement = 'strip' | 'split';

export type ScrapbookTool = 'canvas' | 'paper' | 'prints' | 'stickers' | 'text';

export interface ScrapbookItem {
  id: string;
  kind: 'print' | 'sticker' | 'text';
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  scale: number; // relative to canvas width
  angle: number; // degrees
  // print
  index?: number; // -1 for full strip, 0..n-1 for individual frame
  // sticker
  type?: string;
  pack?: string;
  // text
  text?: string;
  color?: string;
  font?: 'sans' | 'serif' | 'mono';
  baseScale?: number;
}

export interface ScrapbookState {
  ratio: ScrapbookRatio;
  paper: string; // preset paper id or 'custom'
  customPaperUrl?: string | null;
  arrangement: ScrapbookArrangement;
  border: 'none' | 'thin' | 'polaroid';
  ink: string;
  packs: string[];
  items: ScrapbookItem[];
  selected: string | null;
}
