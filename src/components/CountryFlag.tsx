import type { RegionCode } from '../types/domain';

interface CountryFlagProps {
  region?: RegionCode | 'MM' | 'ALL';
  className?: string;
}

/**
 * Crisp inline SVG country flags (zero network requests, consistent across all OS/browsers).
 */
export function CountryFlag({ region, className = 'h-3.5 w-5' }: CountryFlagProps) {
  const base = `inline-block shrink-0 overflow-hidden rounded-[3px] ring-1 ring-black/10 dark:ring-white/15 ${className}`;

  switch (region) {
    case 'TH':
      return (
        <svg viewBox="0 0 30 20" className={base} aria-hidden="true">
          <rect width="30" height="20" fill="#A51931" />
          <rect y="3.33" width="30" height="13.34" fill="#F4F5F8" />
          <rect y="6.67" width="30" height="6.66" fill="#2D2A4A" />
        </svg>
      );
    case 'SG':
      return (
        <svg viewBox="0 0 30 20" className={base} aria-hidden="true">
          <rect width="30" height="10" fill="#EF3340" />
          <rect y="10" width="30" height="10" fill="#FFFFFF" />
          <circle cx="7.5" cy="5" r="3.4" fill="#FFFFFF" />
          <circle cx="8.6" cy="5" r="3.1" fill="#EF3340" />
          <g fill="#FFFFFF">
            <circle cx="9.6" cy="3.1" r="0.55" />
            <circle cx="11.2" cy="4.2" r="0.55" />
            <circle cx="10.6" cy="6.1" r="0.55" />
            <circle cx="8.6" cy="6.1" r="0.55" />
            <circle cx="8.0" cy="4.2" r="0.55" />
          </g>
        </svg>
      );
    case 'CN':
      return (
        <svg viewBox="0 0 30 20" className={base} aria-hidden="true">
          <rect width="30" height="20" fill="#DE2910" />
          <polygon points="5,2.5 5.8,5 8.4,5 6.3,6.5 7.1,9 5,7.4 2.9,9 3.7,6.5 1.6,5 4.2,5" fill="#FFDE00" />
          <g fill="#FFDE00">
            <circle cx="10" cy="2.5" r="0.85" />
            <circle cx="12" cy="4.4" r="0.85" />
            <circle cx="12" cy="7.2" r="0.85" />
            <circle cx="10" cy="9.2" r="0.85" />
          </g>
        </svg>
      );
    case 'JP':
      return (
        <svg viewBox="0 0 30 20" className={base} aria-hidden="true">
          <rect width="30" height="20" fill="#FFFFFF" />
          <circle cx="15" cy="10" r="5.5" fill="#BC002D" />
        </svg>
      );
    case 'KR':
      return (
        <svg viewBox="0 0 30 20" className={base} aria-hidden="true">
          <rect width="30" height="20" fill="#FFFFFF" />
          <circle cx="15" cy="10" r="4.6" fill="#CD2E3A" />
          <path d="M10.4 10a4.6 4.6 0 0 0 9.2 0 2.3 2.3 0 0 1-4.6 0 2.3 2.3 0 0 0-4.6 0Z" fill="#0047A0" />
          <g stroke="#111827" strokeWidth="0.9" strokeLinecap="butt">
            <line x1="6.2" y1="4.8" x2="8.8" y2="3.0" />
            <line x1="7.0" y1="6.0" x2="9.6" y2="4.2" />
            <line x1="21.2" y1="3.0" x2="23.8" y2="4.8" />
            <line x1="20.4" y1="4.2" x2="23.0" y2="6.0" />
            <line x1="6.2" y1="15.2" x2="8.8" y2="17.0" />
            <line x1="7.0" y1="14.0" x2="9.6" y2="15.8" />
            <line x1="21.2" y1="17.0" x2="23.8" y2="15.2" />
            <line x1="20.4" y1="15.8" x2="23.0" y2="14.0" />
          </g>
        </svg>
      );
    case 'US':
      return (
        <svg viewBox="0 0 30 20" className={base} aria-hidden="true">
          <rect width="30" height="20" fill="#FFFFFF" />
          {[0, 2, 4, 6, 8, 10, 12].map((i) => (
            <rect key={i} y={i * (20 / 13)} width="30" height={20 / 13} fill="#B22234" />
          ))}
          <rect width="13" height={(20 / 13) * 7} fill="#3C3B6E" />
          <g fill="#FFFFFF">
            <circle cx="2.5" cy="2.1" r="0.6" />
            <circle cx="5.2" cy="2.1" r="0.6" />
            <circle cx="7.9" cy="2.1" r="0.6" />
            <circle cx="10.6" cy="2.1" r="0.6" />
            <circle cx="3.8" cy="4.4" r="0.6" />
            <circle cx="6.5" cy="4.4" r="0.6" />
            <circle cx="9.2" cy="4.4" r="0.6" />
            <circle cx="2.5" cy="6.7" r="0.6" />
            <circle cx="5.2" cy="6.7" r="0.6" />
            <circle cx="7.9" cy="6.7" r="0.6" />
            <circle cx="10.6" cy="6.7" r="0.6" />
            <circle cx="3.8" cy="8.9" r="0.6" />
            <circle cx="6.5" cy="8.9" r="0.6" />
            <circle cx="9.2" cy="8.9" r="0.6" />
          </g>
        </svg>
      );
    case 'EU':
      return (
        <svg viewBox="0 0 30 20" className={base} aria-hidden="true">
          <rect width="30" height="20" fill="#003399" />
          <g fill="#FFCC00">
            {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => {
              const rad = (deg * Math.PI) / 180;
              const cx = 15 + 6 * Math.cos(rad);
              const cy = 10 + 6 * Math.sin(rad);
              return <circle key={deg} cx={cx} cy={cy} r="0.85" />;
            })}
          </g>
        </svg>
      );
    case 'MM':
      return (
        <svg viewBox="0 0 30 20" className={base} aria-hidden="true">
          <rect width="30" height="6.67" fill="#FECB00" />
          <rect y="6.67" width="30" height="6.66" fill="#34B233" />
          <rect y="13.33" width="30" height="6.67" fill="#EA2839" />
          <polygon
            points="15,3.8 16.5,8.4 21.3,8.4 17.4,11.2 18.9,15.8 15,13 11.1,15.8 12.6,11.2 8.7,8.4 13.5,8.4"
            fill="#FFFFFF"
          />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 30 20" className={base} aria-hidden="true">
          <rect width="30" height="20" fill="#0A7EA4" />
          <circle cx="15" cy="10" r="6" fill="none" stroke="#FFFFFF" strokeWidth="1.2" />
          <ellipse cx="15" cy="10" rx="2.6" ry="6" fill="none" stroke="#FFFFFF" strokeWidth="1.1" />
          <line x1="9" y1="10" x2="21" y2="10" stroke="#FFFFFF" strokeWidth="1.1" />
        </svg>
      );
  }
}
