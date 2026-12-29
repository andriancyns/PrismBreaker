import { useCallback, useEffect, useRef, useState } from 'react';
import { HudOverlay } from './components/HudOverlay';
import { LeaderboardModal } from './components/LeaderboardModal';
import { StatusModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';
import { PrismBreakerEngine } from './game/engine';
import {
  DEFAULT_LEADERBOARD,
  getBestScore,
  insertLeaderboardScore,
  loadLeaderboard,
  saveLeaderboard,
} from './game/leaderboard';
import { HudSnapshot, LeaderboardEntry, MAX_LIVES } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  state: 'title',
  score: 0,
  bestScore: getBestScore(DEFAULT_LEADERBOARD),
  stage: 1,
  isBossStage: false,
  lives: MAX_LIVES,
  maxLives: MAX_LIVES,
  combo: 0,
  maxCombo: 0,
  bricksBroken: 0,
  bossesDefeated: 0,
  activePowerUps: [],
  boss: null,
  ballStuck: false,
  stageBanner: null,
  muted: false,
  endOutcome: null,
  runSnapshot: null,
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<PrismBreakerEngine | null>(null);

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(() => loadLeaderboard());
  const [hud, setHud] = useState<HudSnapshot>(() => ({
    ...INITIAL_HUD,
    bestScore: getBestScore(loadLeaderboard()),
  }));
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [lastSavedId, setLastSavedId] = useState<string | null>(null);

  // Mount the 60fps simulation canvas once inside an isolated sibling node
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const initialBoard = loadLeaderboard();
    const engine = new PrismBreakerEngine(canvas, getBestScore(initialBoard), {
      onHudChange: (snapshot) => {
        setHud(snapshot);
      },
    });

    engineRef.current = engine;
    engine.mount();

    // Honor ?autostart=1 (and optional ?stage=N) for immediate start
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const stageParam = Number.parseInt(params.get('stage') || '1', 10);
      const startStage = Number.isFinite(stageParam) && stageParam >= 1 ? stageParam : 1;
      engine.startNewGame(startStage);
    }

    return () => {
      engine.unmount();
      engineRef.current = null;
    };
  }, []);

  // Keep engine best score synced with leaderboard
  useEffect(() => {
    engineRef.current?.setBestScore(getBestScore(leaderboard));
  }, [leaderboard]);

  // Pause background attract-mode redraws while Leaderboard modal covers viewport
  useEffect(() => {
    engineRef.current?.setModalOpen(showLeaderboard);
  }, [showLeaderboard]);

  const handleStart = useCallback(() => {
    setShowLeaderboard(false);
    engineRef.current?.startNewGame(1);
  }, []);

  // Title-to-Start keyboard handshake (Enter or Space while on Title screen)
  useEffect(() => {
    if (hud.state !== 'title' || showLeaderboard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        handleStart();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hud.state, showLeaderboard, handleStart]);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleRestart = useCallback(() => {
    engineRef.current?.startNewGame(1);
  }, []);

  const handleReturnTitle = useCallback(() => {
    engineRef.current?.returnToTitle();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleSubmitScore = useCallback(
    (name: string): string | null => {
      if (!hud.runSnapshot) return null;
      const { entries, insertedId } = insertLeaderboardScore(leaderboard, {
        name,
        score: hud.runSnapshot.score,
        stage: hud.runSnapshot.stageReached,
        maxCombo: hud.runSnapshot.maxCombo,
      });
      setLeaderboard(entries);
      saveLeaderboard(entries);
      setLastSavedId(insertedId);
      return insertedId;
    },
    [hud.runSnapshot, leaderboard]
  );

  const handleResetLeaderboard = useCallback(() => {
    setLeaderboard([]);
    saveLeaderboard([]);
    setLastSavedId(null);
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#060811]">
      {/* Isolated full-viewport game canvas sibling */}
      <div className="absolute inset-0">
        <canvas
          ref={canvasRef}
          data-testid="game-canvas"
          className="block h-full w-full"
          aria-label="Prism Breaker game arena"
        />
      </div>

      {/* Title Screen Overlay */}
      {hud.state === 'title' && (
        <TitleOverlay
          bestScore={hud.bestScore}
          muted={hud.muted}
          onStart={handleStart}
          onOpenLeaderboard={() => setShowLeaderboard(true)}
          onToggleMute={handleToggleMute}
        />
      )}

      {/* Active Playing / Paused HUD */}
      {(hud.state === 'playing' || hud.state === 'paused') && (
        <HudOverlay
          hud={hud}
          onTogglePause={handleTogglePause}
          onRestart={handleRestart}
          onToggleMute={handleToggleMute}
        />
      )}

      {/* Pause & Game Over Modals */}
      {(hud.state === 'paused' || hud.state === 'gameover') && (
        <StatusModal
          hud={hud}
          leaderboard={leaderboard}
          onResume={handleTogglePause}
          onRestart={handleRestart}
          onReturnTitle={handleReturnTitle}
          onSubmitScore={handleSubmitScore}
        />
      )}

      {/* Standalone Leaderboard Modal (from Title Screen) */}
      {showLeaderboard && hud.state === 'title' && (
        <LeaderboardModal
          entries={leaderboard}
          highlightId={lastSavedId}
          onClose={() => setShowLeaderboard(false)}
          onReset={handleResetLeaderboard}
        />
      )}
    </main>
  );
}
