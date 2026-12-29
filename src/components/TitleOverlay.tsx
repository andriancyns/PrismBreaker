import React from 'react';

interface TitleOverlayProps {
  bestScore: number;
  muted: boolean;
  onStart: () => void;
  onOpenLeaderboard: () => void;
  onToggleMute: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  bestScore,
  muted,
  onStart,
  onOpenLeaderboard,
  onToggleMute,
}) => {
  return (
    <div
      className="fixed inset-0 z-20 flex flex-col items-center justify-between px-4 py-6 sm:px-8 sm:py-8 pointer-events-none"
      style={{
        background:
          'radial-gradient(ellipse 68% 58% at 50% 48%, rgba(6, 8, 17, 0.88) 0%, rgba(6, 8, 17, 0.56) 62%, rgba(6, 8, 17, 0.25) 100%)',
      }}
    >
      {/* Top utility row: quiet best score + mute button */}
      <div className="w-full max-w-5xl flex items-center justify-between">
        <div className="flex items-baseline gap-2.5 text-slate-300">
          <span className="text-[11px] font-semibold tracking-[0.18em] uppercase text-slate-400">
            High Score
          </span>
          <span className="font-mono-num text-base font-bold text-cyan-300 hud-stroke">
            {bestScore.toLocaleString()}
          </span>
        </div>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          title={muted ? 'Unmute (M)' : 'Mute (M)'}
          className="pointer-events-auto flex h-10 w-10 items-center justify-center border border-cyan-400/35 bg-[#0A0F1F]/90 text-cyan-300 transition-transform duration-150 hover:border-cyan-300 hover:text-white active:scale-95 focus-visible:outline-2 focus-visible:outline-cyan-400 arcade-chamfer-sm cursor-pointer"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M11 5L6 9H3v6h3l5 4V5z" strokeLinejoin="round" />
            {muted ? (
              <path d="M22 9l-6 6M16 9l6 6" strokeLinecap="round" />
            ) : (
              <>
                <path d="M15.5 8.5a5 5 0 010 7" strokeLinecap="round" />
                <path d="M18.5 5.5a9 9 0 010 13" strokeLinecap="round" />
              </>
            )}
          </svg>
        </button>
      </div>

      {/* Center focal lockup over calm negative space */}
      <div className="flex flex-col items-center text-center max-w-2xl w-full my-auto pt-10 pb-2">
        {/* Bespoke inline SVG title emblem */}
        <svg
          viewBox="0 0 560 156"
          className="w-full max-w-[500px] h-auto mb-6 select-none"
          role="img"
          aria-label="Prism Breaker"
        >
          {/* Geometric shattered prism crest */}
          <g transform="translate(280, 34)">
            <polygon
              points="0,-28 24,-8 14,18 -14,18 -24,-8"
              fill="#0A1022"
              stroke="#22D3EE"
              strokeWidth="2.5"
            />
            <polygon points="0,-20 14,-5 0,10 -14,-5" fill="#22D3EE" opacity="0.92" />
            <polygon points="0,-20 14,-5 0,-3" fill="#FFFFFF" opacity="0.82" />
            {/* Left & right refracted light shards */}
            <polygon points="-32,-12 -52,-4 -36,6" fill="#F59E0B" />
            <polygon points="32,-12 52,-4 36,6" fill="#FB3B6B" />
            <line x1="-175" y1="-2" x2="-66" y2="-2" stroke="#22D3EE" strokeWidth="1.5" opacity="0.45" />
            <line x1="66" y1="-2" x2="175" y2="-2" stroke="#FB3B6B" strokeWidth="1.5" opacity="0.45" />
          </g>

          {/* Bold display lockup */}
          <text
            x="280"
            y="108"
            textAnchor="middle"
            fill="#F8FAFC"
            stroke="#060811"
            strokeWidth="8"
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 800,
              fontSize: '72px',
              letterSpacing: '0.09em',
              paintOrder: 'stroke fill',
            }}
          >
            PRISM BREAKER
          </text>

          {/* Crisp underline beam */}
          <rect x="116" y="126" width="160" height="3" fill="#22D3EE" />
          <rect x="284" y="126" width="90" height="3" fill="#F59E0B" />
          <rect x="382" y="126" width="62" height="3" fill="#FB3B6B" />
        </svg>

        {/* Primary & Secondary Menu Actions (<= 2 actions) */}
        <div className="pointer-events-auto flex flex-col sm:flex-row items-center justify-center gap-3.5 w-full sm:w-auto">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart();
            }}
            className="w-full sm:w-auto min-w-[200px] min-h-[48px] px-9 py-3 bg-[#22D3EE] text-[#060811] font-display text-2xl font-extrabold tracking-[0.12em] uppercase transition-transform duration-150 hover:bg-[#67E8F9] hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 arcade-chamfer cursor-pointer whitespace-nowrap shrink-0"
            style={{ boxShadow: '0 0 28px rgba(34, 211, 238, 0.35)' }}
          >
            Play Game
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenLeaderboard();
            }}
            className="w-full sm:w-auto min-w-[180px] min-h-[48px] px-7 py-3 bg-[#0C1326] text-slate-100 border border-slate-600/80 font-display text-xl font-bold tracking-[0.1em] uppercase transition-transform duration-150 hover:border-amber-400 hover:text-amber-300 hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 arcade-chamfer cursor-pointer whitespace-nowrap shrink-0"
          >
            Leaderboard
          </button>
        </div>
      </div>

      {/* Single flat, borderless control-hint line in bottom safe margin */}
      <p className="text-xs sm:text-[13px] font-medium tracking-[0.06em] text-slate-200/95 text-center hud-stroke">
        Mouse or A / D Move <span aria-hidden="true" className="mx-1.5 text-cyan-400">·</span> Space / Click Launch &amp; Laser{' '}
        <span aria-hidden="true" className="mx-1.5 text-cyan-400">·</span> P / Esc Pause{' '}
        <span aria-hidden="true" className="mx-1.5 text-cyan-400">·</span> M Mute
      </p>
    </div>
  );
};
