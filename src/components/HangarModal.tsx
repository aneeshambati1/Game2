import React from 'react';
import { PLANES, UPGRADES } from '../game/config';
import { getUpgradeCost } from '../game/progression';
import type { PlaneId, ProgressSave, UpgradeKey } from '../game/types';
import { StarCoinIcon } from './StarCoinIcon';

interface HangarModalProps {
  progress: ProgressSave;
  onSelectOrBuyPlane: (id: PlaneId) => void;
  onBuyUpgrade: (key: UpgradeKey) => void;
  onLaunch: () => void;
  onClose: () => void;
}

const PlaneSilhouette: React.FC<{ id: PlaneId; accent: string }> = ({ id, accent }) => {
  if (id === 'solar-wasp') {
    return (
      <svg viewBox="0 0 80 46" className="h-9 w-16" aria-hidden="true">
        <path
          d="M40 3 L45 16 L76 26 L70 32 L45 27 L44 39 L51 43 L29 43 L36 39 L35 27 L10 32 L4 26 L35 16 Z"
          fill={`${accent}28`}
          stroke={accent}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <ellipse cx="40" cy="18" rx="3" ry="6" fill={accent} fillOpacity="0.85" />
      </svg>
    );
  }
  if (id === 'valkyrie-x') {
    return (
      <svg viewBox="0 0 80 46" className="h-9 w-16" aria-hidden="true">
        <path
          d="M40 2 L44 15 L78 24 L76 30 L45 26 L47 41 L55 44 L25 44 L33 41 L35 26 L4 30 L2 24 L36 15 Z"
          fill={`${accent}28`}
          stroke={accent}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <ellipse cx="40" cy="17" rx="3" ry="6.5" fill={accent} fillOpacity="0.85" />
      </svg>
    );
  }
  if (id === 'apex-nova') {
    return (
      <svg viewBox="0 0 80 46" className="h-9 w-16" aria-hidden="true">
        <path
          d="M40 2 L46 14 L64 20 L78 36 L68 38 L53 28 L46 39 L52 44 L28 44 L34 39 L27 28 L12 38 L2 36 L16 20 L34 14 Z"
          fill={`${accent}30`}
          stroke={accent}
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <circle cx="40" cy="24" r="5" fill="none" stroke="#ffd047" strokeWidth="1.2" />
        <ellipse cx="40" cy="15" rx="2.8" ry="5.5" fill="#ffd047" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 80 46" className="h-9 w-16" aria-hidden="true">
      <path
        d="M40 3 L45 17 L73 30 L71 36 L45 31 L46 42 L53 44 L27 44 L34 42 L35 31 L9 36 L7 30 L35 17 Z"
        fill={`${accent}26`}
        stroke={accent}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <ellipse cx="40" cy="18" rx="2.8" ry="6" fill={accent} fillOpacity="0.85" />
    </svg>
  );
};

const UpgradeIcon: React.FC<{ kind: UpgradeKey; color: string }> = ({ kind, color }) => (
  <div
    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
    style={{
      borderColor: `${color}55`,
      background: `linear-gradient(145deg, ${color}24 0%, rgba(10,16,28,0.45) 100%)`,
      color,
    }}
  >
    {kind === 'laser' ? (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="6" />
        <line x1="12" y1="2" x2="12" y2="6" />
        <line x1="12" y1="18" x2="12" y2="22" />
        <line x1="2" y1="12" x2="6" y2="12" />
        <line x1="18" y1="12" x2="22" y2="12" />
      </svg>
    ) : kind === 'hull' ? (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M12 2l8 4v6c0 5-3.4 9.5-8 10-4.6-.5-8-5-8-10V6l8-4z" />
      </svg>
    ) : (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M6 3v7a6 6 0 0 0 12 0V3" />
        <line x1="6" y1="7" x2="9" y2="7" />
        <line x1="15" y1="7" x2="18" y2="7" />
      </svg>
    )}
  </div>
);

export const HangarModal: React.FC<HangarModalProps> = ({
  progress,
  onSelectOrBuyPlane,
  onBuyUpgrade,
  onLaunch,
  onClose,
}) => {
  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-3.5 sm:p-6">
      {/* Subtle right & top edge gradients so the live 3D jet shines on the left */}
      <div className="pointer-events-none fixed inset-y-0 right-0 -z-10 w-full sm:w-[490px] bg-gradient-to-l from-[#040812]/86 via-[#040812]/54 to-transparent" />
      <div className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-20 bg-gradient-to-b from-[#040812]/72 to-transparent" />

      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to title"
            className="pointer-events-auto flex h-10 items-center gap-2 rounded-full border border-white/22 bg-[#08101f]/50 px-4 text-[11px] font-semibold tracking-[0.2em] text-[#f5efe2]/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-all hover:border-white/55 hover:bg-white/12 active:scale-95"
          >
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2">
              <polyline points="15 18 9 12 15 6" />
            </svg>
            BACK
          </button>
          <div>
            <div className="text-[9px] font-semibold tracking-[0.3em] text-[#47f7ff]/90 hud-label-shadow">
              SKY HANGAR
            </div>
            <div className="font-display text-2xl sm:text-3xl font-bold leading-none tracking-[0.14em] text-[#f7f2e7] hud-label-shadow">
              FLEET &amp; GEAR
            </div>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-[#ffd029]/45 bg-[#120d03]/55 px-4 py-1.5 shadow-[inset_0_1px_0_rgba(255,235,150,0.28),0_0_20px_rgba(255,208,41,0.16)]">
          <StarCoinIcon className="h-5 w-5" />
          <span
            data-testid="hangar-coins"
            className="font-display text-xl font-bold leading-none text-[#ffe27a] tabular-nums"
          >
            {progress.coins.toLocaleString()}
          </span>
        </div>
      </div>

      {/* Rounded Translucent Collectible Hangar Card Deck */}
      <div className="pointer-events-auto ml-auto mt-auto flex max-h-[82vh] w-full max-w-[430px] flex-col overflow-hidden rounded-3xl border border-white/18 bg-[#070d1b]/68 shadow-[0_28px_72px_rgba(0,0,0,0.62),inset_0_1px_0_rgba(255,255,255,0.16)]">
        <div className="min-h-0 flex-1 overflow-y-auto p-3.5 sm:p-4 flex flex-col gap-3">
        {/* Aircraft Cards */}
        <div>
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-[10px] font-semibold tracking-[0.26em] text-[#f5efe2]/75">
              AIRCRAFT
            </span>
            <span className="rounded-full border border-[#47f7ff]/35 bg-[#47f7ff]/10 px-2.5 py-0.5 text-[9px] font-semibold tracking-[0.18em] text-[#8ef8ff]">
              {progress.unlockedPlanes.length}/{PLANES.length} OWNED
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {PLANES.map((p) => {
              const owned = progress.unlockedPlanes.includes(p.id);
              const equipped = progress.selectedPlane === p.id;
              const canAfford = progress.coins >= p.cost;
              const speedPct = Math.round(52 + (p.speedBonus / 10) * 44);
              const firePct = Math.round((p.boltCount === 3 ? 96 : 62 + (1 - p.fireRateMul) * 115));
              const hullPct = Math.round(62 + p.hullBonus * 32);

              return (
                <button
                  key={p.id}
                  type="button"
                  data-plane={p.id}
                  onClick={() => onSelectOrBuyPlane(p.id)}
                  className="group relative flex flex-col items-stretch overflow-hidden rounded-2xl border p-2.5 text-left transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.97]"
                  style={{
                    borderColor: equipped
                      ? `${p.accentHex}d0`
                      : owned
                        ? 'rgba(255,255,255,0.22)'
                        : canAfford
                          ? 'rgba(255,208,41,0.58)'
                          : 'rgba(255,255,255,0.12)',
                    background: equipped
                      ? `linear-gradient(155deg, ${p.accentHex}24 0%, rgba(10,18,34,0.62) 58%, rgba(6,10,20,0.72) 100%)`
                      : 'linear-gradient(155deg, rgba(255,255,255,0.06) 0%, rgba(8,14,28,0.58) 100%)',
                    boxShadow: equipped
                      ? `0 0 24px ${p.accentHex}28, inset 0 1px 0 rgba(255,255,255,0.26)`
                      : 'inset 0 1px 0 rgba(255,255,255,0.12)',
                  }}
                >
                  {/* Top status chip */}
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className="rounded-full px-2 py-0.5 text-[8px] font-bold tracking-[0.18em] inline-flex items-center gap-1 tabular-nums"
                      style={{
                        backgroundColor: equipped
                          ? `${p.accentHex}2a`
                          : owned
                            ? 'rgba(255,255,255,0.09)'
                            : canAfford
                              ? 'rgba(255,208,41,0.18)'
                              : 'rgba(255,255,255,0.05)',
                        color: equipped
                          ? p.accentHex
                          : owned
                            ? '#e2e8f0'
                            : canAfford
                              ? '#ffe27a'
                              : '#7a8ba0',
                      }}
                    >
                      {equipped ? (
                        'FLYING'
                      ) : owned ? (
                        'EQUIP'
                      ) : (
                        <>
                          <StarCoinIcon className="h-3 w-3" />
                          <span>{p.cost}</span>
                        </>
                      )}
                    </span>
                  </div>

                  {/* Bespoke aircraft silhouette showcase */}
                  <div className="my-1.5 flex items-center justify-center">
                    <PlaneSilhouette id={p.id} accent={p.accentHex} />
                  </div>

                  <div className="font-display text-base sm:text-lg font-bold leading-none tracking-[0.08em] text-[#f7f2e7]">
                    {p.name}
                  </div>
                  <div className="mt-0.5 min-h-[22px] text-[9px] font-medium leading-tight tracking-[0.08em] text-[#f5efe2]/55">
                    {p.tagline}
                  </div>

                  {/* Compact rounded stat bars */}
                  <div className="mt-1.5 flex flex-col gap-1">
                    {[
                      { label: 'SPD', pct: speedPct },
                      { label: 'PWR', pct: Math.min(100, firePct) },
                      { label: 'HUL', pct: Math.min(100, hullPct) },
                    ].map((s) => (
                      <div key={s.label} className="flex items-center gap-1.5">
                        <span className="w-6 text-[7px] font-semibold tracking-[0.16em] text-[#f5efe2]/45">
                          {s.label}
                        </span>
                        <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${s.pct}%`,
                              backgroundColor: p.accentHex,
                              boxShadow: `0 0 6px ${p.accentHex}88`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Upgrade Cards */}
        <div>
          <div className="mb-2 px-1 text-[10px] font-semibold tracking-[0.26em] text-[#f5efe2]/75">
            UPGRADES
          </div>
          <div className="flex flex-col gap-1.5">
            {UPGRADES.map((u) => {
              const lv = progress.upgrades[u.key] ?? 1;
              const cost = getUpgradeCost(u.key, lv);
              const maxed = cost === null;
              const canAfford = cost !== null && progress.coins >= cost;

              return (
                <div
                  key={u.key}
                  className="flex items-center gap-2.5 rounded-2xl border border-white/15 bg-white/[0.045] px-3 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                >
                  <UpgradeIcon kind={u.key} color={u.accentHex} />
                  <div className="min-w-0 flex-1">
                    <div className="font-display text-base font-semibold leading-none tracking-[0.1em] text-[#f7f2e7]">
                      {u.name}
                    </div>
                    <div className="mt-0.5 text-[9px] tracking-[0.1em] text-[#f5efe2]/55">
                      {u.tagline}
                    </div>
                    <div className="mt-1.5 flex items-center gap-1">
                      {Array.from({ length: u.maxLevel }).map((_, i) => (
                        <div
                          key={i}
                          className="h-1.5 w-4 rounded-full"
                          style={{
                            backgroundColor: i < lv ? u.accentHex : 'rgba(255,255,255,0.14)',
                            boxShadow: i < lv ? `0 0 8px ${u.accentHex}88` : 'none',
                          }}
                        />
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-upgrade={u.key}
                    disabled={maxed || !canAfford}
                    onClick={() => onBuyUpgrade(u.key)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border px-3.5 py-2 font-display text-xs font-bold tracking-[0.16em] transition-all active:scale-95 disabled:opacity-45"
                    style={{
                      borderColor: maxed
                        ? 'rgba(255,255,255,0.16)'
                        : canAfford
                          ? `${u.accentHex}aa`
                          : 'rgba(255,255,255,0.16)',
                      background: maxed
                        ? 'rgba(255,255,255,0.04)'
                        : canAfford
                          ? `${u.accentHex}24`
                          : 'rgba(255,255,255,0.04)',
                      color: maxed ? '#94a3b8' : canAfford ? '#ffffff' : '#8092a8',
                    }}
                  >
                    {maxed ? (
                      'MAX'
                    ) : (
                      <>
                        <StarCoinIcon className="h-3.5 w-3.5" />
                        <span>{cost}</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
        </div>

        {/* Pinned translucent glowing Launch CTA footer */}
        <div className="shrink-0 border-t border-white/10 bg-[#050a14]/50 p-3 sm:p-3.5">
          <button
            type="button"
            data-start="true"
            onClick={onLaunch}
            className="flex w-full items-center justify-center gap-3 rounded-2xl border border-[#ffd029]/85 bg-gradient-to-r from-[#ffd029]/30 via-[#ffaa18]/34 to-[#ffd029]/30 py-2.5 font-display text-lg sm:text-xl font-bold tracking-[0.26em] text-[#fff6cc] shadow-[0_0_24px_rgba(255,208,41,0.28),inset_0_1px_0_rgba(255,245,190,0.45)] transition-all hover:bg-[#ffd029]/45 hover:text-white active:scale-[0.98]"
          >
            <span>LAUNCH</span>
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4">
              <line x1="4" y1="12" x2="20" y2="12" />
              <polyline points="14 6 20 12 14 18" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
};
