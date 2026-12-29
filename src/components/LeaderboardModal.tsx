import React, { useEffect, useState } from 'react';
import { LeaderboardEntry } from '../game/types';

interface LeaderboardModalProps {
  entries: LeaderboardEntry[];
  highlightId?: string | null;
  onClose: () => void;
  onReset: () => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  entries,
  highlightId,
  onClose,
  onReset,
}) => {
  const [confirmingReset, setConfirmingReset] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#04060E]/85"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leaderboard-title"
    >
      <div className="w-full max-w-lg bg-[#0A1022] border border-cyan-400/45 p-6 sm:p-7 arcade-chamfer shadow-2xl">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <h2
              id="leaderboard-title"
              className="font-display text-3xl font-extrabold tracking-[0.1em] uppercase text-slate-50"
            >
              Local Leaderboard
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Top arcade runs saved on this device
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close leaderboard"
            className="flex h-10 w-10 items-center justify-center border border-slate-700 text-slate-300 hover:border-cyan-400 hover:text-white transition-colors arcade-chamfer-sm cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* Scores Table */}
        <div className="mt-4 overflow-x-auto">
          {entries.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-400">
              No scores recorded yet. Play a round to claim the top spot.
            </p>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] font-semibold tracking-[0.14em] uppercase text-slate-400">
                  <th className="py-2 pr-2">Rank</th>
                  <th className="py-2 px-2">Callsign</th>
                  <th className="py-2 px-2 text-right">Stage</th>
                  <th className="py-2 px-2 text-right">Combo</th>
                  <th className="py-2 pl-2 text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {entries.map((entry, idx) => {
                  const isHighlighted = highlightId === entry.id;
                  return (
                    <tr
                      key={entry.id}
                      className={
                        isHighlighted
                          ? 'bg-cyan-400/12 text-cyan-200'
                          : idx === 0
                            ? 'text-amber-200'
                            : 'text-slate-200'
                      }
                    >
                      <td className="py-2.5 pr-2 font-mono-num text-sm font-bold text-slate-400">
                        #{idx + 1}
                      </td>
                      <td className="py-2.5 px-2 font-mono-num text-sm font-bold tracking-wider">
                        {entry.name}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-num text-sm text-slate-300">
                        {String(entry.stage).padStart(2, '0')}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-num text-sm text-slate-400">
                        {entry.maxCombo}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono-num text-sm font-bold">
                        {entry.score.toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer Actions */}
        <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between gap-3">
          {!confirmingReset ? (
            <button
              type="button"
              onClick={() => setConfirmingReset(true)}
              className="text-xs font-semibold text-slate-400 hover:text-rose-400 transition-colors cursor-pointer py-2"
            >
              Reset Local Scores
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onReset();
                  setConfirmingReset(false);
                }}
                className="px-3 py-1.5 text-xs font-bold uppercase tracking-wider bg-rose-500 text-white hover:bg-rose-400 transition-colors arcade-chamfer-sm cursor-pointer"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmingReset(false)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2.5 bg-cyan-400 text-[#060811] font-display text-lg font-extrabold tracking-[0.1em] uppercase hover:bg-cyan-300 transition-colors arcade-chamfer-sm cursor-pointer whitespace-nowrap shrink-0"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
