import { useState } from 'react';

interface ProductVisualProps {
  name: string;
  sku: string;
  category: string;
  imageUrl?: string | null;
}

const PALETTES: Record<string, [string, string, string]> = {
  Lighting: ['#f4efe6', '#d8b47c', '#292524'],
  Workspace: ['#ecece8', '#6b705c', '#1f2937'],
  Audio: ['#ebeef1', '#3b526b', '#111827'],
  Kitchen: ['#f3ece8', '#a05a40', '#2b211e'],
  Carry: ['#eaf0ed', '#0f5c4d', '#1c1917'],
  General: ['#efeee9', '#78716c', '#1c1917'],
};

export function ProductVisual({ name, sku, category, imageUrl }: ProductVisualProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imageUrl && !imgFailed) {
    return (
      <img
        src={imageUrl}
        alt={name}
        onError={() => setImgFailed(true)}
        loading="lazy"
      />
    );
  }

  const [bg, accent, ink] = PALETTES[category] ?? PALETTES.General;
  const seed = sku.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const cx = 140 + (seed % 40) - 20;

  return (
    <svg
      viewBox="0 0 320 240"
      width="100%"
      height="100%"
      role="img"
      aria-label={name}
      style={{ display: 'block', background: bg }}
    >
      <defs>
        <radialGradient id={`g-${sku}`} cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.6" />
          <stop offset="100%" stopColor={bg} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="320" height="240" fill={`url(#g-${sku})`} />
      <ellipse cx="160" cy="196" rx="68" ry="9" fill={ink} opacity="0.08" />

      {category === 'Lighting' && (
        <g>
          <path
            d={`M160 190 L160 112 Q160 72 ${cx} 72`}
            stroke={ink}
            strokeWidth="5"
            fill="none"
            strokeLinecap="round"
          />
          <rect x="132" y="184" width="56" height="10" rx="5" fill={ink} />
          <circle cx={cx} cy="90" r="32" fill={accent} opacity="0.88" />
          <circle cx={cx - 8} cy="80" r="8" fill="#ffffff" opacity="0.4" />
        </g>
      )}

      {category === 'Audio' && (
        <g>
          <rect x="104" y="64" width="112" height="126" rx="18" fill={ink} />
          <circle cx="160" cy="118" r="34" fill={accent} />
          <circle cx="160" cy="118" r="14" fill={bg} opacity="0.9" />
          <circle cx="160" cy="166" r="10" fill={bg} opacity="0.45" />
        </g>
      )}

      {category === 'Workspace' && (
        <g>
          <rect x="74" y="96" width="172" height="90" rx="10" fill={ink} opacity="0.9" />
          <rect x="86" y="108" width="148" height="66" rx="6" fill={bg} opacity="0.92" />
          <rect x="98" y="120" width="22" height="14" rx="3" fill={accent} />
          <rect x="126" y="120" width="22" height="14" rx="3" fill={ink} opacity="0.18" />
          <rect x="154" y="120" width="22" height="14" rx="3" fill={ink} opacity="0.18" />
          <rect x="182" y="120" width="40" height="14" rx="3" fill={ink} opacity="0.18" />
          <rect x="98" y="142" width="124" height="14" rx="3" fill={ink} opacity="0.22" />
        </g>
      )}

      {category === 'Kitchen' && (
        <g>
          <path d="M126 110 H194 L186 188 H134 Z" fill={accent} />
          <path d="M194 128 Q224 134 218 164 Q212 178 190 174" stroke={ink} strokeWidth="6" fill="none" strokeLinecap="round" />
          <rect x="122" y="100" width="76" height="12" rx="6" fill={ink} />
          <path d="M148 86 Q152 72 146 60" stroke={ink} strokeWidth="2.5" opacity="0.28" fill="none" strokeLinecap="round" />
          <path d="M168 88 Q174 74 166 58" stroke={ink} strokeWidth="2.5" opacity="0.28" fill="none" strokeLinecap="round" />
        </g>
      )}

      {category === 'Carry' && (
        <g>
          <path d="M138 78 Q160 44 182 78" stroke={ink} strokeWidth="7" fill="none" strokeLinecap="round" />
          <rect x="112" y="78" width="96" height="114" rx="22" fill={accent} />
          <rect x="126" y="122" width="68" height="48" rx="10" fill={ink} opacity="0.18" />
          <line x1="126" y1="138" x2="194" y2="138" stroke="#fff" strokeWidth="3" opacity="0.6" strokeLinecap="round" />
        </g>
      )}

      {!['Lighting', 'Audio', 'Workspace', 'Kitchen', 'Carry'].includes(category) && (
        <g>
          <rect x="110" y="78" width="100" height="100" rx="18" fill={accent} />
          <circle cx="160" cy="128" r="24" fill={bg} opacity="0.7" />
        </g>
      )}

      <text
        x="18"
        y="224"
        fill={ink}
        opacity="0.45"
        fontSize="10"
        fontFamily="ui-monospace, monospace"
        letterSpacing="1"
      >
        {sku}
      </text>
    </svg>
  );
}
