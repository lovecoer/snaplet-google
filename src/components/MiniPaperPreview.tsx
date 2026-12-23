import { computeStripGeometry, isDarkHex } from '../lib/layouts';
import { PhotoLayout } from '../lib/types';

interface MiniPaperPreviewProps {
  layout: Pick<PhotoLayout, 'cols' | 'ratio' | 'margin' | 'count'>;
  paperColor?: string;
  logoUrl?: string | null;
  maxWidth?: number;
  maxHeight?: number;
  className?: string;
}

export function MiniPaperPreview({
  layout,
  paperColor = '#fffdf5',
  logoUrl,
  maxWidth = 72,
  maxHeight = 112,
  className = '',
}: MiniPaperPreviewProps) {
  const geom = computeStripGeometry(layout, layout.count, { logo: true, date: false });
  const scale = Math.min(maxWidth / geom.width, maxHeight / geom.height);
  const w = Math.round(geom.width * scale);
  const h = Math.round(geom.height * scale);
  const dark = isDarkHex(paperColor);

  return (
    <div
      className={`relative shadow-[0_8px_20px_rgba(32,24,14,0.22)] shrink-0 ${className}`}
      style={{
        width: `${w}px`,
        height: `${h}px`,
        backgroundColor: paperColor,
        borderRadius: '2px',
      }}
      aria-hidden="true"
    >
      {geom.frames.map((f, i) => (
        <div
          key={i}
          className="absolute"
          style={{
            left: `${(f.x / geom.width) * 100}%`,
            top: `${(f.y / geom.height) * 100}%`,
            width: `${(f.w / geom.width) * 100}%`,
            height: `${(f.h / geom.height) * 100}%`,
            background:
              i % 2 === 0
                ? 'linear-gradient(145deg, #bfb5a2 0%, #8e887a 100%)'
                : 'linear-gradient(135deg, #d7c9b3 0%, #9b9282 100%)',
          }}
        />
      ))}
      {geom.logo && logoUrl && (
        <img
          src={logoUrl}
          alt=""
          className="absolute object-contain pointer-events-none"
          style={{
            left: `${(geom.logo.x / geom.width) * 100}%`,
            top: `${(geom.logo.y / geom.height) * 100}%`,
            width: `${(geom.logo.w / geom.width) * 100}%`,
            height: `${(geom.logo.h / geom.height) * 100}%`,
            filter: dark ? 'invert(1) brightness(1.05)' : 'none',
            opacity: 0.85,
          }}
        />
      )}
    </div>
  );
}
