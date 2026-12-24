import { useEffect, useState } from 'react';
import { getDeterministicAvatarIndex, getDiceBearAvatarUrl } from '../utils/cargoLogic';

export const AVATAR_PRESETS = [
  { label: 'Ocean Express', bg: '#0B3C5D', accent: '#0E9CC4', fg: '#FFFFFF' },
  { label: 'Sunset Drop', bg: '#F26430', accent: '#FFD2BD', fg: '#FFFFFF' },
  { label: 'Cerulean Sky', bg: '#0A7EA4', accent: '#BAE6FD', fg: '#FFFFFF' },
  { label: 'Ice Mist', bg: '#E9F5FA', accent: '#0A7EA4', fg: '#0B3C5D' },
  { label: 'Warm Apricot', bg: '#FFF1EB', accent: '#F26430', fg: '#0B3C5D' },
  { label: 'Deep Pacific', bg: '#072942', accent: '#FF8C3B', fg: '#F8FAFC' },
] as const;

interface AvatarProps {
  name: string;
  seed: string;
  avatarUrl?: string;
  presetIndex?: number;
  size?: number;
  className?: string;
}

export function AvatarPatternSVG({
  presetIndex,
  seed,
  size = 48,
}: {
  presetIndex?: number;
  seed: string;
  size?: number;
}) {
  const index =
    typeof presetIndex === 'number' && presetIndex >= 0 && presetIndex < AVATAR_PRESETS.length
      ? presetIndex
      : getDeterministicAvatarIndex(seed, AVATAR_PRESETS.length);
  const preset = AVATAR_PRESETS[index];
  const patternType = index % 3;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className="block h-full w-full"
    >
      <rect width="64" height="64" fill={preset.bg} />
      {patternType === 0 && (
        <>
          <circle cx="52" cy="14" r="20" fill={preset.accent} fillOpacity="0.28" />
          <path d="M0 44L64 26V64H0V44Z" fill={preset.accent} fillOpacity="0.14" />
        </>
      )}
      {patternType === 1 && (
        <>
          <rect x="38" y="0" width="26" height="64" fill={preset.accent} fillOpacity="0.18" />
          <path d="M6 0L40 64" stroke={preset.accent} strokeOpacity="0.32" strokeWidth="2.5" />
        </>
      )}
      {patternType === 2 && (
        <>
          <circle cx="32" cy="32" r="24" stroke={preset.accent} strokeOpacity="0.32" strokeWidth="2.5" />
          <path d="M0 54H64" stroke={preset.accent} strokeOpacity="0.22" strokeWidth="1.5" />
        </>
      )}
      <circle cx="32" cy="24" r="10.5" fill={preset.fg} fillOpacity="0.95" />
      <path
        d="M14 58C14 46.954 22.059 38 32 38C41.941 38 50 46.954 50 58V64H14V58Z"
        fill={preset.fg}
        fillOpacity="0.95"
      />
    </svg>
  );
}

function sanitizeAvatarUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

export function Avatar({
  name,
  seed,
  avatarUrl,
  presetIndex,
  size = 44,
  className = '',
}: AvatarProps) {
  const cleanAvatarUrl = sanitizeAvatarUrl(avatarUrl);
  const diceBearSrc = getDiceBearAvatarUrl(seed || name || 'DropSwift');
  const [primaryFailed, setPrimaryFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  useEffect(() => {
    setPrimaryFailed(false);
  }, [cleanAvatarUrl]);

  useEffect(() => {
    setFallbackFailed(false);
  }, [diceBearSrc]);

  const usePrimaryPhoto = Boolean(cleanAvatarUrl) && !primaryFailed;
  const activeSrc = usePrimaryPhoto ? cleanAvatarUrl : !fallbackFailed ? diceBearSrc : '';
  const dimensionStyle = { width: size, height: size };

  if (activeSrc) {
    return (
      <div
        style={dimensionStyle}
        className={`shrink-0 overflow-hidden rounded-full border border-[#0B3C5D]/15 bg-[#E9F5FA] dark:border-sky-300/25 dark:bg-[#132E47] ${className}`}
      >
        <img
          src={activeSrc}
          alt={`${name} avatar`}
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => {
            if (usePrimaryPhoto) {
              setPrimaryFailed(true);
            } else {
              setFallbackFailed(true);
            }
          }}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      style={dimensionStyle}
      className={`shrink-0 overflow-hidden rounded-full border border-[#0B3C5D]/15 dark:border-sky-300/25 ${className}`}
      role="img"
      aria-label={`${name} avatar`}
    >
      <AvatarPatternSVG presetIndex={presetIndex} seed={seed} size={size} />
    </div>
  );
}
