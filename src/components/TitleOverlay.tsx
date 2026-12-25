import React from 'react';
import { StarCoinIcon } from './StarCoinIcon';

interface TitleOverlayProps {
  bestScore: number;
  rankTitle: string;
  coins: number;
  planeName: string;
  muted: boolean;
  onStart: () => void;
  onOpenHangar: () => void;
  onToggleMute: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  bestScore,
  rankTitle,
  coins,
  planeName,
  muted,
  onStart,
  onOpenHangar,
  onToggleMute,
}) => {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* Subtle cinema letterbox bars framing the widescreen horizon */}
      <div className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-14 bg-gradient-to-b from-[#04070d]/80 to-transparent" />
      <div className="pointer-events-none fixed inset-x-0 bottom-0 -z-10 h-24 bg-gradient-to-t from-[#04070d]/85 to-transparent" />
      <div
        className="pointer-events-none fixed inset-y-0 left-0 -z-10 w-[52%]"
        style={{
          background:
            'linear-gradient(90deg, rgba(4, 7, 13, 0.72) 0%, rgba(4, 7, 13, 0.34) 55%, rgba(4, 7, 13, 0) 100%)',
        }}
      />

      <div className="flex items-center justify-end gap-2.5 p-6 sm:p-10">
        <div className="flex items-center gap-2 rounded-full border border-[#ffd029]/45 bg-[#120d03]/48 px-3.5 py-1.5 shadow-[inset_0_1px_0_rgba(255,235,150,0.26),0_0_18px_rgba(255,208,41,0.14)]">
          <StarCoinIcon className="h-4 w-4" />
          <span className="font-display text-lg font-bold leading-none text-[#ffe27a] tabular-nums">
            {coins.toLocaleString()}
          </span>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border border-white/22 bg-[#070d1a]/45 text-[#f5efe2]/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-all hover:border-white/60 hover:bg-white/12 hover:text-white active:scale-95"
        >
          {muted ? (
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              <line x1="23" y1="9" x2="17" y2="15" />
              <line x1="17" y1="9" x2="23" y2="15" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          )}
        </button>
      </div>

      {/* Minimalist luxury architectural lockup over dark atmospheric cliff negative space */}
      <div className="anim-fade-up my-auto -mt-12 sm:-mt-20 px-7 sm:px-14 md:px-20">
        <svg
          viewBox="0 0 520 116"
          className="w-full max-w-[330px] sm:max-w-[480px]"
          role="img"
          aria-label="SUNBREAK"
        >
          {/* Minimal centered split-horizon solar emblem */}
          <g transform="translate(0, 6)">
            <line x1="0" y1="16" x2="210" y2="16" stroke="#e8b86d" strokeWidth="1.2" strokeOpacity="0.65" />
            <path d="M222,16 A12,12 0 0,1 246,16 Z" fill="#fff0cc" />
            <line x1="258" y1="16" x2="468" y2="16" stroke="#f5efe2" strokeWidth="1" strokeOpacity="0.4" />
          </g>

          {/* Ultra-refined tall cinema wordmark */}
          <text
            x="0"
            y="96"
            fontFamily="Barlow Condensed, sans-serif"
            fontWeight="700"
            fontSize="78"
            letterSpacing="16"
            fill="#f7f2e7"
          >
            SUNBREAK
          </text>
        </svg>

        <div className="mt-4 h-[1px] w-60 bg-[#f5efe2]/25" />

        <div className="mt-6 flex flex-wrap items-center gap-3.5 sm:gap-4">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart();
            }}
            className="pointer-events-auto group inline-flex items-center gap-3 rounded-2xl border border-[#ffd029]/80 bg-gradient-to-b from-[#ffd029]/30 to-[#ff9814]/22 px-8 py-3 font-display text-xl font-bold tracking-[0.26em] text-[#fff8dc] shadow-[0_0_26px_rgba(255,208,41,0.22),inset_0_1px_0_rgba(255,245,190,0.45)] transition-all duration-150 hover:border-[#ffe57f] hover:from-[#ffd029]/46 hover:to-[#ff9814]/34 hover:text-white active:scale-[0.97]"
          >
            <span>ENTER</span>
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-1"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              aria-hidden="true"
            >
              <line x1="4" y1="12" x2="20" y2="12" />
              <polyline points="14 6 20 12 14 18" />
            </svg>
          </button>

          <button
            type="button"
            data-hangar="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenHangar();
            }}
            className="pointer-events-auto inline-flex items-center gap-2.5 rounded-2xl border border-[#47f7ff]/55 bg-[#061c2e]/48 px-6 py-3 font-display text-lg font-bold tracking-[0.22em] text-[#a5f9ff] shadow-[0_0_20px_rgba(71,247,255,0.16),inset_0_1px_0_rgba(255,255,255,0.22)] transition-all hover:border-[#47f7ff] hover:bg-[#47f7ff]/20 hover:text-white active:scale-[0.97]"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 2L4 20l8-4 8 4L12 2z" />
            </svg>
            <span>HANGAR</span>
          </button>

          {bestScore > 0 ? (
            <div className="border-l border-[#f5efe2]/35 pl-4">
              <div className="text-[10px] font-semibold tracking-[0.24em] text-[#ffd029] hud-label-shadow">
                {rankTitle} · {planeName}
              </div>
              <div className="font-display text-2xl font-semibold leading-none text-[#f7f2e7] tabular-nums hud-label-shadow">
                {bestScore.toLocaleString()}
              </div>
            </div>
          ) : (
            <div className="border-l border-[#f5efe2]/30 pl-4">
              <div className="text-[10px] font-semibold tracking-[0.24em] text-[#8ef8ff] hud-label-shadow">
                {rankTitle} · JET
              </div>
              <div className="font-display text-xl font-semibold leading-none tracking-[0.12em] text-[#f7f2e7] hud-label-shadow">
                {planeName}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Hair-thin borderless bottom control line */}
      <div className="px-7 pb-6 sm:px-14 sm:pb-8 md:px-20 text-[11px] font-medium tracking-[0.2em] text-[#f5efe2]/55">
        <span>WASD / ARROWS FLY · Q / E ROLL · SPACE FIRE · SHIFT DRIVE · ESC PAUSE</span>
      </div>
    </div>
  );
};
