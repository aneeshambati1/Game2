import React, { useState } from 'react';
import type { HudSnapshot } from '../game/types';
import { StarCoinIcon } from './StarCoinIcon';

interface GameHudProps {
  snap: HudSnapshot;
  onPause: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onOverdrive: () => void;
  onDash: (dir: number) => void;
  onTouchFire: (firing: boolean) => void;
}

const ShieldSegment: React.FC<{ full: boolean; cracked: boolean }> = ({ full, cracked }) => (
  <div
    className="h-2 w-5 sm:h-2.5 sm:w-7 rounded-full transition-colors duration-150"
    style={{
      backgroundColor: full
        ? '#f5efe2'
        : cracked
          ? 'rgba(255, 86, 64, 0.72)'
          : 'rgba(245, 239, 226, 0.16)',
      boxShadow: full ? '0 0 10px rgba(130, 240, 255, 0.35)' : 'none',
    }}
    aria-hidden="true"
  />
);

export const GameHud: React.FC<GameHudProps> = ({
  snap,
  onPause,
  onRestart,
  onToggleMute,
  onOverdrive,
  onDash,
  onTouchFire,
}) => {
  const [firingPressed, setFiringPressed] = useState(false);

  const isOverdriveReady = snap.overdrive >= 34 && !snap.overdriveActive;
  const comboColor =
    snap.combo >= 6 ? '#ffcf7d' : snap.combo >= 3 ? '#7cf2ff' : '#f5efe2';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* Subtle top edge cinema vignette for clean HUD readability */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-32 bg-gradient-to-b from-[#03060c]/72 via-[#03060c]/30 to-transparent" />

      {/* Fever mode golden-cyan kinetic edge glow */}
      {snap.feverActive && snap.damageFlash <= 0.02 && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            background:
              'radial-gradient(circle at center, transparent 58%, rgba(255, 208, 41, 0.14) 86%, rgba(0, 246, 255, 0.22) 100%)',
          }}
        />
      )}

      {/* Low-hull peripheral warning vignette */}
      {(snap.lowHullDanger || snap.damageFlash > 0.02) && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            background:
              snap.damageFlash > 0.02
                ? `radial-gradient(circle at center, transparent 48%, rgba(255, 62, 48, ${Math.min(0.54, snap.damageFlash * 0.54)}) 100%)`
                : 'radial-gradient(circle at center, transparent 60%, rgba(255, 68, 48, 0.22) 100%)',
          }}
        />
      )}

      {/* Minimal hairline targeting reticle */}
      <div
        className="pointer-events-none fixed -translate-x-1/2 -translate-y-1/2 transition-transform duration-75"
        style={{
          left: `${snap.reticle.screenX * 100}%`,
          top: `${snap.reticle.screenY * 100}%`,
        }}
      >
        <svg
          viewBox="0 0 64 64"
          className={snap.reticle.locked ? 'h-14 w-14 text-[#ffcf7d]' : 'h-10 w-10 text-[#f5efe2]/45'}
          fill="none"
          aria-hidden="true"
        >
          <path d="M20 12H12V20" stroke="currentColor" strokeWidth="1.4" />
          <path d="M44 12H52V20" stroke="currentColor" strokeWidth="1.4" />
          <path d="M20 52H12V44" stroke="currentColor" strokeWidth="1.4" />
          <path d="M44 52H52V44" stroke="currentColor" strokeWidth="1.4" />
          {snap.reticle.locked ? (
            <>
              <circle cx="32" cy="32" r="9" stroke="currentColor" strokeWidth="1.2" />
              <circle cx="32" cy="32" r="1.8" fill="currentColor" />
            </>
          ) : (
            <circle cx="32" cy="32" r="1.5" fill="currentColor" />
          )}
        </svg>
      </div>

      {/* Transient action callout */}
      {snap.toast && (
        <div
          key={snap.toast.id}
          className="anim-toast-pop pointer-events-none fixed left-1/2 top-[21%] text-center"
        >
          <div
            className="font-display text-2xl sm:text-3xl font-semibold tracking-[0.22em] hud-label-shadow"
            style={{
              color:
                snap.toast.tone === 'gold'
                  ? '#ffd029'
                  : snap.toast.tone === 'cyan'
                    ? '#47f7ff'
                    : snap.toast.tone === 'emerald'
                      ? '#3dffb0'
                      : '#ff6e54',
            }}
          >
            {snap.toast.label}
          </div>
          {snap.toast.sublabel && (
            <div className="mt-0.5 text-[10px] font-medium tracking-[0.28em] text-[#f5efe2]/80 hud-label-shadow">
              {snap.toast.sublabel}
            </div>
          )}
        </div>
      )}

      {/* Perimeter HUD Row (top) */}
      <div className="relative z-10 flex items-start justify-between gap-2 px-3 py-3 sm:px-7 sm:py-5">
        {/* Top-Left: Hull Segments + Boost Line + Speed */}
        <div className="flex flex-col gap-2 min-w-0">
          <div className="flex items-center gap-1" aria-label={`Hull ${snap.hull} of ${snap.maxHull}`}>
            {Array.from({ length: snap.maxHull }).map((_, idx) => (
              <ShieldSegment
                key={idx}
                full={idx < snap.hull}
                cracked={idx === snap.hull && snap.damageFlash > 0.15}
              />
            ))}
            <span className="ml-2 hidden sm:inline text-[10px] font-medium tracking-[0.26em] text-[#f5efe2]/65 hud-label-shadow">
              HULL
            </span>
          </div>

          <div className="w-28 sm:w-44">
            <div className="mb-1 flex items-center justify-between text-[9px] font-medium tracking-[0.24em] text-[#f5efe2]/70 hud-label-shadow">
              <span>{snap.overdriveActive ? 'PHASE' : 'DRIVE'}</span>
              <span className="tabular-nums">{snap.overdrive}%</span>
            </div>
            <div className="h-[3px] w-full overflow-hidden rounded-full bg-[#f5efe2]/18">
              <div
                className="h-full origin-left rounded-full transition-transform duration-100 ease-out"
                style={{
                  transform: `scaleX(${Math.max(0.01, snap.overdrive / 100)})`,
                  backgroundColor: snap.overdriveActive
                    ? '#fff2c9'
                    : isOverdriveReady
                      ? '#6cf6ff'
                      : '#7d8fa6',
                }}
              />
            </div>
          </div>

          <div className="w-28 sm:w-44">
            <div className="mb-1 flex items-center justify-between text-[9px] font-medium tracking-[0.24em] text-[#f5efe2]/70 hud-label-shadow">
              <span>{snap.dashReady ? 'ROLL' : 'COOL'}</span>
              <span className="tabular-nums" style={{ color: snap.dashReady ? '#3dffb0' : '#94a3b8' }}>
                {snap.dashReady ? 'READY' : `${Math.round((1 - snap.dashCooldownFrac) * 100)}%`}
              </span>
            </div>
            <div className="h-[3px] w-full overflow-hidden rounded-full bg-[#f5efe2]/15">
              <div
                className="h-full origin-left rounded-full transition-transform duration-100 ease-out"
                style={{
                  transform: `scaleX(${Math.max(0.02, 1 - snap.dashCooldownFrac)})`,
                  backgroundColor: snap.dashReady ? '#3dffb0' : '#4a6b82',
                }}
              />
            </div>
          </div>

          <div className="flex items-baseline gap-1.5">
            <span className="font-display text-xl sm:text-3xl font-semibold leading-none text-[#f7f2e7] tabular-nums hud-label-shadow">
              {snap.speedKmh}
            </span>
            <span className="text-[9px] font-medium tracking-[0.24em] text-[#f5efe2]/55 hud-label-shadow">
              KM/H
            </span>
          </div>
        </div>

        {/* Top-Center: Level Target Bar + Sector Readout */}
        <div className="hidden sm:flex flex-col items-center gap-1.5 pt-0.5">
          <div className="flex items-center gap-2.5 text-[10px] font-semibold tracking-[0.24em] text-[#f7f2e7]/95 hud-label-shadow">
            <span className="rounded-full border border-[#ffd029]/55 bg-[#120d03]/50 px-2.5 py-0.5 text-[#ffd029] shadow-[inset_0_1px_0_rgba(255,244,184,0.22)]">
              LV {snap.level}
            </span>
            <span>S{snap.sectorIndex} · {snap.sectorName}</span>
          </div>
          <div className="h-[4px] w-48 overflow-hidden rounded-full bg-[#f5efe2]/18">
            <div
              className="h-full origin-left rounded-full transition-transform duration-150"
              style={{
                transform: `scaleX(${Math.max(0.03, snap.levelProgress)})`,
                backgroundColor: snap.feverActive ? '#47f7ff' : '#ffd029',
                boxShadow: '0 0 10px rgba(255,208,41,0.55)',
              }}
            />
          </div>
          <div className="flex items-center gap-3">
            <div className="font-display text-base font-medium leading-none tracking-[0.12em] text-[#f5efe2]/90 tabular-nums hud-label-shadow">
              {snap.distance.toLocaleString()} M
            </div>
            <div className="flex items-center gap-1.5 rounded-full border border-[#ffd029]/35 bg-[#070d1a]/42 px-2.5 py-0.5 text-[11px] font-bold text-[#ffd029] hud-label-shadow tabular-nums shadow-[inset_0_1px_0_rgba(255,244,184,0.18)]">
              <StarCoinIcon className="h-3.5 w-3.5" />
              <span>{snap.coins.toLocaleString()}</span>
            </div>
            {snap.gateStreak > 0 && (
              <div className="text-[10px] font-semibold tracking-[0.2em] text-[#3dffb0] hud-label-shadow tabular-nums">
                STREAK ×{snap.gateStreak}
              </div>
            )}
            {snap.feverActive && (
              <div className="text-[10px] font-semibold tracking-[0.22em] text-[#ffd029] hud-label-shadow">
                FEVER
              </div>
            )}
          </div>
        </div>

        {/* Top-Right: Score + Combo + Hairline Utility Buttons */}
        <div className="flex flex-col sm:flex-row items-end sm:items-start gap-2 sm:gap-4 shrink-0">
          <div className="text-right">
            <div className="flex items-baseline justify-end gap-2">
              <span
                className="font-display text-base sm:text-xl font-semibold tabular-nums hud-label-shadow"
                style={{ color: comboColor }}
              >
                ×{snap.combo}
              </span>
              <span
                data-testid="hud-score"
                className="font-display text-2xl sm:text-4xl font-semibold leading-none text-[#f7f2e7] tabular-nums hud-label-shadow"
              >
                {snap.score.toLocaleString()}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-end gap-2">
              <span className="text-[9px] font-medium tracking-[0.26em] text-[#f5efe2]/55 hud-label-shadow">
                SCORE
              </span>
              <div className="h-[3px] w-10 sm:w-14 overflow-hidden rounded-full bg-[#f5efe2]/15">
                <div
                  className="h-full origin-left rounded-full"
                  style={{
                    transform: `scaleX(${snap.combo > 1 ? snap.comboTimerFrac : 0})`,
                    backgroundColor: comboColor,
                  }}
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:pt-0.5">
            <button
              type="button"
              tabIndex={-1}
              aria-label={snap.muted ? 'Unmute audio' : 'Mute audio'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="pointer-events-auto flex h-8.5 w-8.5 items-center justify-center rounded-xl border border-white/22 bg-[#070d1a]/42 text-[#f5efe2]/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-all hover:border-white/55 hover:bg-[#0e182e]/55 hover:text-white active:scale-95"
            >
              {snap.muted ? (
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                  <line x1="23" y1="9" x2="17" y2="15" />
                  <line x1="17" y1="9" x2="23" y2="15" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                </svg>
              )}
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Restart run"
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              className="pointer-events-auto flex h-8.5 w-8.5 items-center justify-center rounded-xl border border-white/22 bg-[#070d1a]/42 text-[#f5efe2]/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-all hover:border-white/55 hover:bg-[#0e182e]/55 hover:text-white active:scale-95"
            >
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
              </svg>
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause game"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              className="pointer-events-auto flex h-8.5 w-8.5 items-center justify-center rounded-xl border border-white/22 bg-[#070d1a]/42 text-[#f5efe2]/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-all hover:border-white/55 hover:bg-[#0e182e]/55 hover:text-white active:scale-95"
            >
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor">
                <rect x="6" y="4" width="3.5" height="16" rx="1.2" />
                <rect x="14.5" y="4" width="3.5" height="16" rx="1.2" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Compact Left-Side Active Goals Mini-Cards (desktop) */}
      <div className="pointer-events-none fixed bottom-6 left-6 hidden md:flex flex-col gap-1.5">
        {snap.missions.map((m) => (
          <div
            key={m.id}
            className="flex items-center gap-2 rounded-xl border bg-[#070d1a]/48 px-3 py-1.5 text-[10px] font-medium tracking-[0.12em] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
            style={{
              borderColor: m.completed ? 'rgba(61,255,176,0.42)' : 'rgba(255,208,41,0.28)',
              color: m.completed ? '#98ffcf' : 'rgba(247,242,231,0.9)',
            }}
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{
                backgroundColor: m.completed ? '#3dffb0' : '#ffd029',
                boxShadow: m.completed
                  ? '0 0 6px rgba(61,255,176,0.55)'
                  : '0 0 6px rgba(255,208,41,0.45)',
              }}
              aria-hidden="true"
            />
            <span className="truncate max-w-[160px]">{m.label}</span>
            <span className="ml-auto pl-1 font-display text-xs font-bold tabular-nums">
              {m.completed ? '✓' : `${m.current}/${m.target}`}
            </span>
          </div>
        ))}
      </div>

      {/* Sleek Translucent Rounded Action Deck (both Desktop & Mobile!) */}
      <div className="pointer-events-none fixed bottom-4 left-3 right-3 sm:bottom-6 sm:left-auto sm:right-6 flex items-end justify-between sm:justify-end">
        <div className="flex flex-col gap-1 sm:hidden">
          <div className="flex items-center gap-1.5 rounded-full border border-[#ffd029]/35 bg-[#070d1a]/48 px-2.5 py-0.5 text-[10px] font-bold text-[#ffd029] hud-label-shadow tabular-nums shadow-[inset_0_1px_0_rgba(255,244,184,0.16)]">
            <span>LV {snap.level}</span>
            <span className="opacity-50">·</span>
            <StarCoinIcon className="h-3 w-3" />
            <span>{snap.coins.toLocaleString()}</span>
          </div>
          {snap.gateStreak > 0 && (
            <div className="pl-1 text-[9px] font-semibold tracking-[0.2em] text-[#3dffb0] hud-label-shadow tabular-nums">
              STREAK ×{snap.gateStreak}
            </div>
          )}
          <div className="pl-1 text-[9px] font-medium tracking-[0.2em] text-[#f5efe2]/65 hud-label-shadow">
            DRAG TO STEER
          </div>
        </div>

        <div className="flex items-end gap-2 sm:gap-2.5">
          {/* ROLL Button */}
          <button
            type="button"
            tabIndex={-1}
            aria-label="Barrel roll dodge"
            onClick={(e) => {
              e.currentTarget.blur();
              onDash(1);
            }}
            className="pointer-events-auto relative flex h-13.5 w-15.5 sm:h-15.5 sm:w-18.5 flex-col items-center justify-center overflow-hidden rounded-2xl border transition-all hover:brightness-115 active:scale-94"
            style={{
              borderColor: snap.dashReady ? 'rgba(61,255,176,0.78)' : 'rgba(255,255,255,0.18)',
              background: snap.dashReady
                ? 'linear-gradient(180deg, rgba(24,132,96,0.42) 0%, rgba(7,24,22,0.48) 100%)'
                : 'rgba(10,16,28,0.34)',
              boxShadow: snap.dashReady
                ? '0 8px 24px rgba(0,0,0,0.28), 0 0 18px rgba(61,255,176,0.24), inset 0 1px 0 rgba(255,255,255,0.28)'
                : 'inset 0 1px 0 rgba(255,255,255,0.12)',
              color: snap.dashReady ? '#e6fff4' : '#94a3b8',
            }}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4 sm:h-5 sm:w-5" fill="none" stroke="currentColor" strokeWidth="2.1">
              <path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5" />
              <polyline points="20 4 20 8.5 15.5 8.5" />
              <path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.5" />
            </svg>
            <span className="mt-0.5 font-display text-[11px] font-bold leading-none tracking-[0.18em]">
              ROLL
            </span>
            <span className="hidden sm:block text-[8px] tracking-[0.16em] opacity-65">Q / E</span>
            <div className="absolute inset-x-2.5 bottom-1.5 h-[2.5px] overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full origin-left rounded-full"
                style={{
                  transform: `scaleX(${Math.max(0.04, 1 - snap.dashCooldownFrac)})`,
                  backgroundColor: snap.dashReady ? '#3dffb0' : '#64748b',
                }}
              />
            </div>
          </button>

          {/* DRIVE Button */}
          <button
            type="button"
            tabIndex={-1}
            aria-label="Activate overdrive"
            onClick={(e) => {
              e.currentTarget.blur();
              onOverdrive();
            }}
            className="pointer-events-auto relative flex h-13.5 w-16.5 sm:h-15.5 sm:w-20.5 flex-col items-center justify-center overflow-hidden rounded-2xl border transition-all hover:brightness-115 active:scale-94"
            style={{
              borderColor: snap.overdriveActive
                ? 'rgba(255,216,74,0.88)'
                : isOverdriveReady
                  ? 'rgba(71,247,255,0.82)'
                  : 'rgba(255,255,255,0.18)',
              background: snap.overdriveActive
                ? 'linear-gradient(180deg, rgba(212,148,18,0.48) 0%, rgba(44,28,4,0.52) 100%)'
                : isOverdriveReady
                  ? 'linear-gradient(180deg, rgba(20,132,168,0.44) 0%, rgba(6,24,38,0.5) 100%)'
                  : 'rgba(10,16,28,0.34)',
              boxShadow: snap.overdriveActive
                ? '0 8px 24px rgba(0,0,0,0.28), 0 0 22px rgba(255,208,41,0.36), inset 0 1px 0 rgba(255,255,255,0.34)'
                : isOverdriveReady
                  ? '0 8px 24px rgba(0,0,0,0.28), 0 0 18px rgba(71,247,255,0.26), inset 0 1px 0 rgba(255,255,255,0.28)'
                  : 'inset 0 1px 0 rgba(255,255,255,0.12)',
              color: snap.overdriveActive ? '#fff7cf' : isOverdriveReady ? '#e4feff' : '#94a3b8',
            }}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4 sm:h-5 sm:w-5" fill="currentColor">
              <polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2" />
            </svg>
            <span className="mt-0.5 font-display text-[11px] font-bold leading-none tracking-[0.18em]">
              {snap.overdriveActive ? 'PHASE' : 'DRIVE'}
            </span>
            <span className="hidden sm:block text-[8px] tracking-[0.16em] opacity-65">SHIFT</span>
            <div className="absolute inset-x-2.5 bottom-1.5 h-[2.5px] overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full origin-left rounded-full"
                style={{
                  transform: `scaleX(${Math.max(0.04, snap.overdrive / 100)})`,
                  backgroundColor: snap.overdriveActive ? '#ffd029' : '#47f7ff',
                }}
              />
            </div>
          </button>

          {/* FIRE Button */}
          <button
            type="button"
            tabIndex={-1}
            aria-label="Fire cannons"
            onPointerDown={(e) => {
              e.stopPropagation();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Pointer capture can be unavailable in embedded webviews.
              }
              setFiringPressed(true);
              onTouchFire(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              setFiringPressed(false);
              onTouchFire(false);
            }}
            onPointerCancel={() => {
              setFiringPressed(false);
              onTouchFire(false);
            }}
            onLostPointerCapture={() => {
              setFiringPressed(false);
              onTouchFire(false);
            }}
            className="pointer-events-auto relative flex h-14.5 w-17.5 sm:h-17.5 sm:w-22.5 flex-col items-center justify-center overflow-hidden rounded-2xl border-[1.5px] transition-all hover:brightness-115 active:scale-92"
            style={{
              borderColor: firingPressed || snap.firingActive ? '#fff7d4' : `${snap.boltHex}cc`,
              background:
                firingPressed || snap.firingActive
                  ? `linear-gradient(180deg, ${snap.boltHex}bf 0%, rgba(255,126,20,0.68) 100%)`
                  : `linear-gradient(180deg, ${snap.boltHex}2e 0%, rgba(10,16,28,0.44) 100%)`,
              boxShadow:
                firingPressed || snap.firingActive
                  ? `0 0 28px ${snap.boltHex}cc, inset 0 1px 0 rgba(255,255,255,0.62)`
                  : `0 8px 26px rgba(0,0,0,0.32), 0 0 18px ${snap.boltHex}3d, inset 0 1px 0 rgba(255,255,255,0.3)`,
              color: firingPressed || snap.firingActive ? '#060a10' : '#f7f2e7',
            }}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5 sm:h-6 sm:w-6" fill="none" stroke="currentColor" strokeWidth="2.1">
              <circle cx="12" cy="12" r="5" />
              <line x1="12" y1="2" x2="12" y2="6" />
              <line x1="12" y1="18" x2="12" y2="22" />
              <line x1="2" y1="12" x2="6" y2="12" />
              <line x1="18" y1="12" x2="22" y2="12" />
              <circle cx="12" cy="12" r="1.5" fill="currentColor" />
            </svg>
            <span className="mt-0.5 font-display text-xs sm:text-sm font-bold leading-none tracking-[0.2em]">
              FIRE
            </span>
            <span className="hidden sm:block text-[8px] tracking-[0.16em] opacity-75">SPACE</span>
          </button>
        </div>
      </div>
    </div>
  );
};
