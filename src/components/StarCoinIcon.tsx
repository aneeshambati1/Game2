import React from 'react';

interface StarCoinIconProps {
  className?: string;
}

/**
 * Glossy multi-layered gold medallion coin icon with recessed rim and specular star gleam.
 */
export const StarCoinIcon: React.FC<StarCoinIconProps> = ({ className = 'h-4 w-4' }) => {
  const id = React.useId();
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-rim`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff3b0" />
          <stop offset="48%" stopColor="#f5b318" />
          <stop offset="100%" stopColor="#9c5a00" />
        </linearGradient>
        <radialGradient id={`${id}-face`} cx="35%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#ffe570" />
          <stop offset="55%" stopColor="#e8940e" />
          <stop offset="100%" stopColor="#8a4700" />
        </radialGradient>
        <linearGradient id={`${id}-star`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fffdf0" />
          <stop offset="100%" stopColor="#ffe066" />
        </linearGradient>
      </defs>
      {/* Outer beveled gold rim */}
      <circle cx="16" cy="16" r="14.5" fill={`url(#${id}-rim)`} />
      {/* Inner recessed coin face */}
      <circle cx="16" cy="16" r="11.2" fill={`url(#${id}-face)`} />
      <circle cx="16" cy="16" r="10.8" fill="none" stroke="#fff3b0" strokeOpacity="0.45" strokeWidth="0.9" />
      {/* Sculpted centered 5-pointed star */}
      <path
        d="M16 7.8 L18.3 12.9 L23.9 13.5 L19.6 17.2 L20.9 22.7 L16 19.8 L11.1 22.7 L12.4 17.2 L8.1 13.5 L13.7 12.9 Z"
        fill={`url(#${id}-star)`}
      />
      {/* Delicate top-left glossy arc highlight */}
      <path
        d="M7.8 11.5 A10 10 0 0 1 17.5 5.4"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.6"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
};
