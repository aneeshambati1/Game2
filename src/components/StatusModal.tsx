import React from 'react';
import type { GamePhase, RunSummary } from '../game/types';
import { StarCoinIcon } from './StarCoinIcon';

interface StatusModalProps {
  phase: GamePhase;
  summary: RunSummary | null;
  onResume: () => void;
  onRestart: () => void;
  onOpenHangar: () => void;
  onTitle: () => void;
}

export const StatusModal: React.FC<StatusModalProps> = ({
  phase,
  summary,
  onResume,
  onRestart,
  onOpenHangar,
  onTitle,
}) => {
  if (phase !== 'paused' && phase !== 'gameover') return null;

  const isGameOver = phase === 'gameover';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#04070d]/72 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isGameOver ? 'Run summary' : 'Game paused'}
        className="anim-fade-up w-full max-w-md rounded-3xl border border-white/20 bg-[#080f1e]/80 p-7 sm:p-8 shadow-[0_32px_80px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.18)]"
      >
        {isGameOver && summary ? (
          <>
            <div className="flex items-start justify-between border-b border-[#f5efe2]/12 pb-4">
              <div>
                <div className="text-[10px] font-medium tracking-[0.26em] text-[#ffcf7d]/85">
                  LV {summary.levelReached} · S{summary.sectorIndex} · {summary.sectorName}
                </div>
                <h2 className="mt-1 font-display text-4xl font-semibold tracking-[0.14em] text-[#f7f2e7]">
                  SIGNAL LOST
                </h2>
              </div>
              {summary.isNewBest && (
                <div className="border border-[#ffcf7d]/60 px-2.5 py-1 text-[9px] font-medium tracking-[0.26em] text-[#ffcf7d]">
                  RECORD
                </div>
              )}
            </div>

            <div className="mt-6 grid grid-cols-3 gap-4 border-b border-[#f5efe2]/12 pb-5">
              <div>
                <div className="text-[9px] font-medium tracking-[0.26em] text-[#f5efe2]/50">
                  SCORE
                </div>
                <div className="mt-1 font-display text-2xl font-semibold text-[#f7f2e7] tabular-nums">
                  {summary.score.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[9px] font-medium tracking-[0.26em] text-[#f5efe2]/50">
                  RECORD
                </div>
                <div className="mt-1 font-display text-2xl font-semibold text-[#ffcf7d] tabular-nums">
                  {summary.bestScore.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[9px] font-medium tracking-[0.26em] text-[#f5efe2]/55">
                  STARS WON
                </div>
                <div className="mt-1 flex items-center gap-1.5 font-display text-2xl font-semibold text-[#ffe27a] tabular-nums">
                  <StarCoinIcon className="h-5 w-5" />
                  <span>+{summary.coinsEarned.toLocaleString()}</span>
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between rounded-2xl border border-white/14 bg-white/[0.045] px-4 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
              <div>
                <div className="text-[9px] font-medium tracking-[0.26em] text-[#f5efe2]/50">
                  PILOT RANK
                </div>
                <div className="font-display text-xl font-semibold tracking-[0.14em] text-[#ffd029]">
                  {summary.rankTitle}
                </div>
              </div>
              {summary.nextRankTitle && summary.nextRankScore !== null && (
                <div className="text-right">
                  <div className="text-[9px] font-medium tracking-[0.22em] text-[#f5efe2]/45">
                    NEXT · {summary.nextRankTitle}
                  </div>
                  <div className="font-display text-sm font-semibold text-[#47f7ff] tabular-nums">
                    +{Math.max(0, summary.nextRankScore - summary.bestScore).toLocaleString()} PTS
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 grid grid-cols-5 gap-1.5 text-center">
              <div className="py-1.5">
                <div className="font-display text-lg font-medium text-[#f7f2e7] tabular-nums">
                  {summary.gatesCleared}
                </div>
                <div className="text-[9px] tracking-[0.18em] text-[#f5efe2]/45">GATES</div>
              </div>
              <div className="py-1.5">
                <div className="font-display text-lg font-medium text-[#3dffb0] tabular-nums">
                  {summary.perfectGates}
                </div>
                <div className="text-[9px] tracking-[0.18em] text-[#f5efe2]/45">PERF</div>
              </div>
              <div className="py-1.5">
                <div className="font-display text-lg font-medium text-[#f7f2e7] tabular-nums">
                  {summary.kills}
                </div>
                <div className="text-[9px] tracking-[0.18em] text-[#f5efe2]/45">KILLS</div>
              </div>
              <div className="py-1.5">
                <div className="font-display text-lg font-medium text-[#f7f2e7] tabular-nums">
                  {summary.grazes}
                </div>
                <div className="text-[9px] tracking-[0.18em] text-[#f5efe2]/45">GRAZES</div>
              </div>
              <div className="py-1.5">
                <div className="font-display text-lg font-medium text-[#ffd029] tabular-nums">
                  ×{summary.maxCombo}
                </div>
                <div className="text-[9px] tracking-[0.18em] text-[#f5efe2]/45">COMBO</div>
              </div>
            </div>

            <div className="mt-7 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                data-start="true"
                onClick={onRestart}
                className="flex-1 rounded-2xl border border-[#ffd029]/80 bg-[#ffd029]/24 py-3 font-display text-lg font-bold tracking-[0.24em] text-[#fff6cc] shadow-[0_0_20px_rgba(255,208,41,0.2),inset_0_1px_0_rgba(255,245,190,0.4)] transition-all hover:bg-[#ffd029]/38 hover:text-white active:scale-[0.97]"
              >
                DEPLOY
              </button>
              <button
                type="button"
                onClick={onOpenHangar}
                className="rounded-2xl border border-[#47f7ff]/60 bg-[#47f7ff]/14 px-5 py-3 font-display text-base font-bold tracking-[0.2em] text-[#a5f9ff] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-all hover:bg-[#47f7ff]/28 hover:text-white active:scale-[0.97]"
              >
                HANGAR
              </button>
              <button
                type="button"
                onClick={onTitle}
                className="rounded-2xl border border-white/20 bg-white/[0.05] px-4 py-3 font-display text-base font-medium tracking-[0.2em] text-[#f5efe2]/85 transition-all hover:border-white/55 hover:bg-white/12 hover:text-white active:scale-[0.97]"
              >
                EXIT
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="border-b border-[#f5efe2]/12 pb-4">
              <div className="text-[10px] font-medium tracking-[0.3em] text-[#8ef6ff]/80">
                FLIGHT HOLD
              </div>
              <h2 className="mt-1 font-display text-4xl font-semibold tracking-[0.14em] text-[#f7f2e7]">
                PAUSED
              </h2>
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onResume}
                className="w-full rounded-2xl border border-[#ffd029]/80 bg-[#ffd029]/24 py-3 font-display text-lg font-bold tracking-[0.26em] text-[#fff6cc] shadow-[inset_0_1px_0_rgba(255,245,190,0.4)] transition-all hover:bg-[#ffd029]/38 hover:text-white active:scale-[0.97]"
              >
                RESUME
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="w-full rounded-2xl border border-white/22 bg-white/[0.06] py-2.5 font-display text-base font-medium tracking-[0.24em] text-[#f5efe2]/90 transition-all hover:border-white/55 hover:bg-white/12 hover:text-white active:scale-[0.97]"
              >
                RESTART
              </button>
              <button
                type="button"
                onClick={onTitle}
                className="w-full rounded-2xl border border-white/14 bg-white/[0.03] py-2.5 font-display text-base font-medium tracking-[0.24em] text-[#f5efe2]/70 transition-all hover:border-white/40 hover:bg-white/10 hover:text-white active:scale-[0.97]"
              >
                EXIT
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
