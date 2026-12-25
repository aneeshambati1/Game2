import { useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { HangarModal } from './components/HangarModal';
import { StatusModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';
import { SunbreakEngine } from './game/engine';
import { createDefaultProgress, createInitialMissions } from './game/progression';
import type { HudSnapshot } from './game/types';

const INITIAL_SNAPSHOT: HudSnapshot = {
  phase: 'title',
  score: 0,
  bestScore: 0,
  distance: 0,
  speedKmh: 750,
  combo: 1,
  comboTimerFrac: 0,
  hull: 5,
  maxHull: 5,
  damageFlash: 0,
  overdrive: 65,
  overdriveActive: false,
  sectorIndex: 1,
  sectorName: 'OBSIDIAN STRAIT',
  sectorProgress: 0,
  muted: false,
  reticle: { locked: false, screenX: 0.5, screenY: 0.5, targetKind: null },
  toast: null,
  summary: null,
  lowHullDanger: false,
  rankTitle: 'ROOKIE',
  coins: 0,
  runCoins: 0,
  level: 1,
  levelProgress: 0,
  selectedPlane: 'vanguard',
  planeName: 'VANGUARD',
  boltHex: '#3ef8ff',
  feverActive: false,
  gateStreak: 0,
  dashReady: true,
  dashCooldownFrac: 0,
  firingActive: false,
  progress: createDefaultProgress(),
  missions: createInitialMissions(),
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SunbreakEngine | null>(null);
  const [snap, setSnap] = useState<HudSnapshot>(INITIAL_SNAPSHOT);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    const engine = new SunbreakEngine(
      el,
      (nextSnap) => setSnap(nextSnap),
      autostart,
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#04070d]">
      {/* Isolated WebGL mount container so HUD updates never re-render the canvas */}
      <div
        ref={mountRef}
        data-testid="sunbreak-canvas-container"
        className="fixed inset-0 h-full w-full"
      />

      {snap.phase === 'title' && (
        <TitleOverlay
          bestScore={snap.bestScore}
          rankTitle={snap.rankTitle}
          coins={snap.coins}
          planeName={snap.planeName}
          muted={snap.muted}
          onStart={() => engineRef.current?.startRun()}
          onOpenHangar={() => engineRef.current?.openHangar()}
          onToggleMute={() => engineRef.current?.toggleMute()}
        />
      )}

      {snap.phase === 'hangar' && (
        <HangarModal
          progress={snap.progress}
          onSelectOrBuyPlane={(id) => engineRef.current?.buyOrSelectPlane(id)}
          onBuyUpgrade={(key) => engineRef.current?.buyUpgrade(key)}
          onLaunch={() => engineRef.current?.startRun()}
          onClose={() => engineRef.current?.closeHangar()}
        />
      )}

      {(snap.phase === 'playing' || snap.phase === 'paused') && (
        <GameHud
          snap={snap}
          onPause={() => engineRef.current?.togglePause()}
          onRestart={() => engineRef.current?.startRun()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onOverdrive={() => engineRef.current?.triggerOverdriveAction()}
          onDash={(dir) => engineRef.current?.triggerDashAction(dir)}
          onTouchFire={(firing) => engineRef.current?.setTouchFire(firing)}
        />
      )}

      <StatusModal
        phase={snap.phase}
        summary={snap.summary}
        onResume={() => engineRef.current?.togglePause()}
        onRestart={() => engineRef.current?.startRun()}
        onOpenHangar={() => engineRef.current?.openHangar()}
        onTitle={() => engineRef.current?.returnToTitle()}
      />
    </main>
  );
}
