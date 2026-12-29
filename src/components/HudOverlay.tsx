import React from 'react';
import { getComboMultiplier } from '../game/physics';
import { HudSnapshot, PowerUpKind } from '../game/types';

interface HudOverlayProps {
  hud: HudSnapshot;
  onTogglePause: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
}

const POWERUP_ACCENT: Record<PowerUpKind, { bar: string; text: string }> = {
  multiball: { bar: '#F59E0B', text: 'text-amber-300' },
  laser: { bar: '#FB3B6B', text: 'text-rose-300' },
  wide: { bar: '#A3E635', text: 'text-lime-300' },
  plasma: { bar: '#C084FC', text: 'text-purple-300' },
  shield: { bar: '#22D3EE', text: 'text-cyan-300' },
};

export const HudOverlay: React.FC<HudOverlayProps> = ({
  hud,
  onTogglePause,
  onRestart,
  onToggleMute,
}) => {
  const comboMult = getComboMultiplier(hud.combo);

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-2.5 sm:px-6 sm:py-3">
      {/* Top Perimeter Strip — keeps >= 85% playfield completely unobstructed */}
      <div className="w-full max-w-[1160px] mx-auto grid grid-cols-[1fr_auto_1fr] items-start gap-2 sm:gap-4">
        {/* Top-Left Cluster: Score, Combo, Best */}
        <div className="flex items-baseline gap-3 sm:gap-5 min-w-0">
          <div className="flex flex-col">
            <span className="text-[10px] sm:text-[11px] font-semibold tracking-[0.18em] uppercase text-slate-400">
              Score
            </span>
            <span
              data-testid="hud-score"
              className="font-mono-num text-xl sm:text-3xl font-bold leading-none text-slate-50 hud-stroke"
            >
              {hud.score.toLocaleString()}
            </span>
          </div>

          <div className="hidden sm:flex flex-col">
            <span className="text-[10px] font-semibold tracking-[0.18em] uppercase text-slate-500">
              Best
            </span>
            <span className="font-mono-num text-sm font-semibold leading-none text-slate-300">
              {hud.bestScore.toLocaleString()}
            </span>
          </div>

          {hud.combo >= 2 && (
            <div className="flex flex-col">
              <span className="text-[10px] font-semibold tracking-[0.18em] uppercase text-amber-400/90">
                {comboMult >= 2 ? 'Multiplier' : 'Streak'}
              </span>
              <span className="font-mono-num text-base sm:text-xl font-bold leading-none text-amber-300 hud-stroke whitespace-nowrap">
                {comboMult >= 2 ? `×${comboMult}` : `${hud.combo} HIT`}
              </span>
            </div>
          )}
        </div>

        {/* Top-Center Cluster: Stage Counter or Live Boss Health Bar */}
        <div className="flex flex-col items-center justify-center min-w-[96px] sm:min-w-[260px]">
          {hud.boss ? (
            <div className="w-[132px] sm:w-[300px] flex flex-col items-center gap-1">
              <div className="w-full flex items-baseline justify-between gap-1.5 text-[10px] sm:text-xs font-bold tracking-[0.12em] uppercase">
                <span className={`truncate ${hud.boss.phase === 2 ? 'text-rose-400' : 'text-amber-300'}`}>
                  {hud.boss.name}
                </span>
                <span className="font-mono-num text-slate-300 shrink-0">
                  {hud.boss.hp}/{hud.boss.maxHp}
                </span>
              </div>
              <div
                className="relative w-full h-3 bg-[#090D1A] border border-rose-500/60 overflow-hidden"
                role="progressbar"
                aria-label="Boss health"
                aria-valuenow={hud.boss.hp}
                aria-valuemin={0}
                aria-valuemax={hud.boss.maxHp}
              >
                {/* Trailing damage ghost bar */}
                <div
                  className="absolute inset-y-0 left-0 bg-amber-300/70 transition-transform duration-150 origin-left"
                  style={{
                    width: '100%',
                    transform: `scaleX(${Math.max(0, hud.boss.ghostHp / Math.max(1, hud.boss.maxHp))})`,
                  }}
                />
                {/* Live HP bar */}
                <div
                  className="absolute inset-y-0 left-0 transition-transform duration-75 origin-left"
                  style={{
                    width: '100%',
                    backgroundColor: hud.boss.phase === 2 ? '#FB3B6B' : '#F59E0B',
                    transform: `scaleX(${Math.max(0, hud.boss.hp / Math.max(1, hud.boss.maxHp))})`,
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center">
              <span className="text-[10px] sm:text-[11px] font-semibold tracking-[0.18em] uppercase text-cyan-400/80">
                Stage
              </span>
              <span
                data-testid="hud-stage"
                className="font-display text-2xl sm:text-3xl font-extrabold leading-none tracking-[0.12em] text-slate-50 hud-stroke"
              >
                {String(hud.stage).padStart(2, '0')}
              </span>
            </div>
          )}
        </div>

        {/* Top-Right Cluster: Vitality Sockets + Utility Controls */}
        <div className="flex items-center justify-end gap-2 sm:gap-4">
          {/* Custom inline SVG vitality sockets */}
          <div
            className="flex items-center gap-1 sm:gap-1.5"
            aria-label={`Lives remaining: ${hud.lives} of ${hud.maxLives}`}
          >
            {Array.from({ length: hud.maxLives }, (_, i) => {
              const filled = i < hud.lives;
              return (
                <svg
                  key={i}
                  viewBox="0 0 24 24"
                  className="h-4 w-4 sm:h-6 sm:w-6"
                  aria-hidden="true"
                >
                  <polygon
                    points="12,2 21,9 17,21 7,21 3,9"
                    fill={filled ? '#22D3EE' : '#090D1A'}
                    stroke={filled ? '#A5F3FC' : '#334155'}
                    strokeWidth="2"
                  />
                  {filled && (
                    <polygon points="12,5 17,9 12,13 7,9" fill="#FFFFFF" opacity="0.65" />
                  )}
                </svg>
              );
            })}
          </div>

          {/* Utility Icon Buttons */}
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              title={hud.muted ? 'Unmute (M)' : 'Mute (M)'}
              className="flex h-9 w-9 items-center justify-center border border-slate-700/90 bg-[#0B1123]/95 text-slate-200 transition-colors hover:border-cyan-400 hover:text-cyan-300 active:scale-95 focus-visible:outline-2 focus-visible:outline-cyan-400 arcade-chamfer-sm cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M11 5L6 9H3v6h3l5 4V5z" strokeLinejoin="round" />
                {hud.muted ? (
                  <path d="M22 9l-6 6M16 9l6 6" strokeLinecap="round" />
                ) : (
                  <path d="M16 8.5a5 5 0 010 7" strokeLinecap="round" />
                )}
              </svg>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTogglePause();
              }}
              aria-label={hud.state === 'paused' ? 'Resume game' : 'Pause game'}
              title="Pause (P / Esc)"
              className="flex h-9 w-9 items-center justify-center border border-slate-700/90 bg-[#0B1123]/95 text-slate-200 transition-colors hover:border-cyan-400 hover:text-cyan-300 active:scale-95 focus-visible:outline-2 focus-visible:outline-cyan-400 arcade-chamfer-sm cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </svg>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              aria-label="Restart run"
              title="Restart (R)"
              className="hidden sm:flex h-9 w-9 items-center justify-center border border-slate-700/90 bg-[#0B1123]/95 text-slate-200 transition-colors hover:border-amber-400 hover:text-amber-300 active:scale-95 focus-visible:outline-2 focus-visible:outline-amber-400 arcade-chamfer-sm cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 12a9 9 0 103-6.7L3 8" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M3 3v5h5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Transient Stage / Boss Intro Banner (non-blocking) */}
      {hud.stageBanner && hud.state === 'playing' && (
        <div className="mx-auto my-auto flex flex-col items-center text-center px-6 py-3 bg-[#080D1B]/90 border-y border-cyan-400/50">
          <span
            className={`font-display text-3xl sm:text-4xl font-extrabold tracking-[0.14em] uppercase hud-stroke ${
              hud.stageBanner.isBoss ? 'text-rose-400' : 'text-cyan-300'
            }`}
          >
            {hud.stageBanner.title}
          </span>
          <span className="text-xs sm:text-sm font-semibold tracking-[0.16em] uppercase text-slate-200 mt-0.5">
            {hud.stageBanner.subtitle}
          </span>
        </div>
      )}

      {/* Bottom Perimeter: Active Power-Up Timers & Centered Launch Prompt */}
      <div className="w-full max-w-[920px] mx-auto px-4 flex items-end justify-between gap-4 min-h-[24px]">
        {/* Active Power-Up Readouts (only when live) */}
        <div className="flex flex-wrap items-center gap-4">
          {hud.activePowerUps.map((p) => {
            const style = POWERUP_ACCENT[p.kind];
            const ratio = Math.max(0, Math.min(1, p.remaining / p.maxDuration));
            return (
              <div key={p.kind} className="flex flex-col gap-1 min-w-[84px]">
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold tracking-[0.1em]">
                  <span className={style.text}>{p.label}</span>
                  <span className="font-mono-num text-slate-200">
                    {p.charges !== undefined ? `×${p.charges}` : `${p.remaining.toFixed(1)}s`}
                  </span>
                </div>
                <div className="h-1.5 w-full bg-slate-800/90 overflow-hidden">
                  <div
                    className="h-full origin-left"
                    style={{
                      backgroundColor: style.bar,
                      transform: `scaleX(${ratio})`,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Docked Ball Launch Hint — tucked cleanly inside playfield center-bottom */}
        {hud.ballStuck && hud.state === 'playing' && (
          <p className="mx-auto text-[11px] sm:text-xs font-semibold tracking-[0.14em] uppercase text-cyan-300 hud-stroke text-center">
            Space or Click to Launch
          </p>
        )}
      </div>
    </div>
  );
};
