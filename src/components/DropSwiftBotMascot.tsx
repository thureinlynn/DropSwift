import React from 'react';

export const BOT_IMAGE_SRC = '/assets/aistudio/Gemini_Generated_Image_abef229870ae77f4_3a09d87c.png';

interface DropSwiftBotMascotProps {
  mood?: 'idle' | 'thinking' | 'mini';
  size?: number;
  showSparkles?: boolean;
  showShadow?: boolean;
  className?: string;
}

/**
 * Animated parachute cargo robot mascot powered by GPU-friendly CSS transforms,
 * breathing shadow, glowing thruster wash, and orbiting sparkles.
 */
export function DropSwiftBotMascot({
  mood = 'idle',
  size = 68,
  showSparkles = false,
  showShadow = false,
  className = '',
}: DropSwiftBotMascotProps) {
  const animClass =
    mood === 'thinking'
      ? 'animate-bot-thinking'
      : mood === 'mini'
        ? 'animate-bot-hover'
        : 'animate-bot-hover';

  return (
    <span
      className={`relative inline-flex select-none flex-col items-center justify-center ${className}`}
      style={{ width: size, height: showShadow ? size + 10 : size }}
      aria-hidden="true"
    >
      {/* Subtle thruster glow aura behind hovering bot */}
      <span
        className="animate-bot-thruster pointer-events-none absolute rounded-full bg-sky-400/35 blur-md"
        style={{
          width: Math.round(size * 0.56),
          height: Math.round(size * 0.34),
          bottom: showShadow ? 14 : 6,
        }}
      />

      {/* Twinkling cyan & tangerine sparkles */}
      {showSparkles && (
        <>
          <span
            className="animate-bot-sparkle-1 pointer-events-none absolute left-0 top-3 h-2 w-2 rounded-full bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.9)]"
          />
          <span
            className="animate-bot-sparkle-2 pointer-events-none absolute right-0 top-2 h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(103,232,249,0.95)]"
          />
          <span
            className="animate-bot-sparkle-3 pointer-events-none absolute bottom-5 right-1 h-1.5 w-1.5 rounded-full bg-orange-300 shadow-[0_0_8px_rgba(253,186,116,0.9)]"
          />
        </>
      )}

      {/* Actual parachute robot artwork, bobbing & gently swaying */}
      <img
        src={BOT_IMAGE_SRC}
        alt=""
        draggable={false}
        className={`relative z-10 object-contain drop-shadow-[0_6px_12px_rgba(11,60,93,0.28)] ${animClass}`}
        style={{ width: size, height: size }}
      />

      {/* Breathing ground shadow synced to hover bob */}
      {showShadow && (
        <span
          className="animate-bot-shadow pointer-events-none absolute bottom-0 rounded-full bg-[#1B365D]/45 blur-[2px] dark:bg-black/60"
          style={{
            width: Math.round(size * 0.52),
            height: 6,
          }}
        />
      )}
    </span>
  );
}
