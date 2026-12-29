import React, { useState } from 'react';
import { qualifiesForLeaderboard, validateCallsign } from '../game/leaderboard';
import { HudSnapshot, LeaderboardEntry } from '../game/types';

interface StatusModalProps {
  hud: HudSnapshot;
  leaderboard: LeaderboardEntry[];
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onSubmitScore: (name: string) => string | null;
}

export const StatusModal: React.FC<StatusModalProps> = ({
  hud,
  leaderboard,
  onResume,
  onRestart,
  onReturnTitle,
  onSubmitScore,
}) => {
  const [callsign, setCallsign] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  if (hud.state === 'paused') {
    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#04060E]/80"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pause-modal-title"
      >
        <div className="w-full max-w-sm bg-[#0A1022] border border-cyan-400/50 p-6 sm:p-7 text-center arcade-chamfer shadow-2xl">
          <h2
            id="pause-modal-title"
            className="font-display text-4xl font-extrabold tracking-[0.12em] uppercase text-slate-50"
          >
            Paused
          </h2>

          <div className="mt-5 grid grid-cols-2 gap-3 border-y border-slate-800 py-4">
            <div>
              <div className="text-[11px] font-semibold tracking-[0.14em] uppercase text-slate-400">
                Score
              </div>
              <div className="font-mono-num text-xl font-bold text-cyan-300 mt-0.5">
                {hud.score.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold tracking-[0.14em] uppercase text-slate-400">
                Stage
              </div>
              <div className="font-mono-num text-xl font-bold text-slate-100 mt-0.5">
                {String(hud.stage).padStart(2, '0')}
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onResume();
              }}
              className="w-full min-h-[46px] px-6 py-2.5 bg-[#22D3EE] text-[#060811] font-display text-xl font-extrabold tracking-[0.1em] uppercase hover:bg-[#67E8F9] transition-colors arcade-chamfer-sm cursor-pointer"
            >
              Resume
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              className="w-full min-h-[44px] px-6 py-2.5 bg-[#111933] border border-slate-700 text-slate-100 font-display text-lg font-bold tracking-[0.1em] uppercase hover:border-amber-400 hover:text-amber-300 transition-colors arcade-chamfer-sm cursor-pointer"
            >
              Restart
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onReturnTitle();
              }}
              className="w-full min-h-[44px] px-6 py-2 text-sm font-semibold text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
            >
              Back to Title
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (hud.state === 'gameover' && hud.runSnapshot) {
    const snap = hud.runSnapshot;
    const canSave = !savedId && qualifiesForLeaderboard(snap.score, leaderboard);

    const handleFormSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const check = validateCallsign(callsign);
      if (!check.valid) {
        setErrorMsg(check.error ?? 'Enter a valid callsign.');
        return;
      }
      const insertedId = onSubmitScore(check.cleaned);
      if (insertedId) {
        setSavedId(insertedId);
        setErrorMsg(null);
      }
    };

    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#04060E]/85 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gameover-modal-title"
      >
        <div className="w-full max-w-md bg-[#0A1022] border border-rose-500/55 p-6 sm:p-7 arcade-chamfer shadow-2xl">
          <div className="text-center">
            <h2
              id="gameover-modal-title"
              className="font-display text-4xl font-extrabold tracking-[0.12em] uppercase text-rose-400"
            >
              Game Over
            </h2>
            {snap.isNewBest && (
              <p className="mt-1 text-xs font-bold tracking-[0.16em] uppercase text-amber-300">
                New High Score
              </p>
            )}
          </div>

          {/* 3 Compact Tabular-Nums Stat Tiles */}
          <div className="mt-5 grid grid-cols-3 gap-2.5 border-y border-slate-800 py-4 text-center">
            <div>
              <div className="text-[10px] font-semibold tracking-[0.14em] uppercase text-slate-400">
                Score
              </div>
              <div className="font-mono-num text-lg sm:text-xl font-bold text-cyan-300 mt-0.5">
                {snap.score.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold tracking-[0.14em] uppercase text-slate-400">
                Stage
              </div>
              <div className="font-mono-num text-lg sm:text-xl font-bold text-slate-100 mt-0.5">
                {String(snap.stageReached).padStart(2, '0')}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold tracking-[0.14em] uppercase text-slate-400">
                {snap.bossHpRemainingPct !== null ? 'Boss Left' : 'Max Combo'}
              </div>
              <div className="font-mono-num text-lg sm:text-xl font-bold text-amber-300 mt-0.5">
                {snap.bossHpRemainingPct !== null
                  ? `${snap.bossHpRemainingPct}%`
                  : `${snap.maxCombo}×`}
              </div>
            </div>
          </div>

          {/* Local Leaderboard Score Entry Form */}
          {canSave && (
            <form onSubmit={handleFormSubmit} className="mt-4">
              <label
                htmlFor="callsign-input"
                className="block text-xs font-semibold tracking-[0.12em] uppercase text-slate-300 mb-2"
              >
                Save Score to Local Leaderboard
              </label>
              <div className="flex gap-2">
                <input
                  id="callsign-input"
                  type="text"
                  maxLength={10}
                  value={callsign}
                  onChange={(e) => {
                    setCallsign(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="CALLSIGN"
                  autoComplete="off"
                  className="flex-1 min-w-0 h-11 px-3.5 bg-[#060914] border border-slate-700 text-slate-100 font-mono-num text-sm font-bold uppercase tracking-widest placeholder:text-slate-600 focus:border-cyan-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="h-11 px-5 bg-amber-400 text-[#060811] font-display text-lg font-extrabold tracking-[0.08em] uppercase hover:bg-amber-300 transition-colors arcade-chamfer-sm cursor-pointer whitespace-nowrap shrink-0"
                >
                  Save
                </button>
              </div>
              {errorMsg && (
                <p role="alert" className="mt-1.5 text-xs font-medium text-rose-400">
                  {errorMsg}
                </p>
              )}
            </form>
          )}

          {/* Compact Top 5 Leaderboard Preview */}
          <div className="mt-4">
            <div className="text-[11px] font-semibold tracking-[0.14em] uppercase text-slate-400 mb-2">
              {savedId ? 'Score Saved · Top Local Runs' : 'Top Local Runs'}
            </div>
            <div className="divide-y divide-slate-800/70 border border-slate-800/80 bg-[#070B18]">
              {leaderboard.slice(0, 5).map((entry, idx) => (
                <div
                  key={entry.id}
                  className={`flex items-center justify-between px-3 py-1.5 text-xs font-mono-num ${
                    savedId === entry.id
                      ? 'bg-cyan-400/15 text-cyan-200 font-bold'
                      : 'text-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <span className="text-slate-500 w-5">#{idx + 1}</span>
                    <span className="font-bold tracking-wider">{entry.name}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="text-slate-500">S{String(entry.stage).padStart(2, '0')}</span>
                    <span className="font-bold text-slate-100">{entry.score.toLocaleString()}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Primary Actions */}
          <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              data-start="true"
              onClick={(e) => {
                e.currentTarget.blur();
                setSavedId(null);
                setCallsign('');
                setErrorMsg(null);
                onRestart();
              }}
              className="flex-1 min-h-[46px] px-6 py-2.5 bg-[#22D3EE] text-[#060811] font-display text-xl font-extrabold tracking-[0.1em] uppercase hover:bg-[#67E8F9] transition-colors arcade-chamfer-sm cursor-pointer whitespace-nowrap"
            >
              Play Again
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                setSavedId(null);
                onReturnTitle();
              }}
              className="min-h-[46px] px-5 py-2.5 bg-[#111933] border border-slate-700 text-slate-200 font-display text-lg font-bold tracking-[0.1em] uppercase hover:border-slate-500 hover:text-white transition-colors arcade-chamfer-sm cursor-pointer whitespace-nowrap"
            >
              Title
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
