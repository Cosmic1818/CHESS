import React from 'react';
import type { Color } from 'chess.js';
import { formatScore } from '../engine/StockfishController';
import type { EngineScore } from '../types/chess';

interface EvalBarProps {
  score: EngineScore | null;
  orientation: Color;
  depth?: number;
  variant: 'vertical' | 'horizontal';
}

/**
 * Computes White's visual percentage (5%..95%) using a smooth logistic curve.
 */
function scoreToWhitePercent(score: EngineScore | null): number {
  if (!score) return 50;
  if (score.type === 'mate') {
    return score.value > 0 ? 97 : 3;
  }
  const clamped = Math.max(-1000, Math.min(1000, score.value));
  const winProb = 1 / (1 + Math.exp(-0.0042 * clamped));
  return Math.max(4, Math.min(96, winProb * 100));
}

export const EvalBar: React.FC<EvalBarProps> = ({ score, orientation, variant }) => {
  const whitePct = scoreToWhitePercent(score);
  const label = formatScore(score);
  const whiteAhead = score ? (score.type === 'mate' ? score.value > 0 : score.value >= 0) : true;

  if (variant === 'horizontal') {
    const leftPct = orientation === 'w' ? whitePct : 100 - whitePct;
    return (
      <div
        className="relative w-full h-6 rounded-md overflow-hidden border border-[#F4EFE6]/12 bg-[#23201C] flex items-center"
        aria-label={`Engine evaluation ${label}`}
      >
        <div
          className="h-full transition-all duration-300 ease-out"
          style={{
            width: `${leftPct}%`,
            backgroundColor: orientation === 'w' ? '#EAE2D3' : '#262320',
          }}
        />
        <div
          className="h-full flex-1 transition-all duration-300 ease-out"
          style={{
            backgroundColor: orientation === 'w' ? '#262320' : '#EAE2D3',
          }}
        />
        {/* Midpoint marker */}
        <div className="absolute left-1/2 top-0 bottom-0 w-px bg-[#C89B3C]/50 pointer-events-none" />
        <span
          className={`absolute left-2.5 font-mono text-[11px] font-semibold tabular-nums ${
            orientation === 'w'
              ? leftPct > 18
                ? 'text-[#181613]'
                : 'text-[#EAE2D3]'
              : leftPct > 18
                ? 'text-[#EAE2D3]'
                : 'text-[#181613]'
          }`}
        >
          {label}
        </span>
      </div>
    );
  }

  // Vertical bar for desktop
  const bottomWhite = orientation === 'w';
  return (
    <div
      className="relative w-8 shrink-0 rounded-lg overflow-hidden border border-[#F4EFE6]/12 bg-[#25221E] flex flex-col select-none"
      aria-label={`Engine evaluation ${label}`}
    >
      {bottomWhite ? (
        <>
          <div
            className="w-full bg-[#24211D] transition-all duration-300 ease-out"
            style={{ height: `${100 - whitePct}%` }}
          />
          <div
            className="w-full bg-[#EAE2D3] transition-all duration-300 ease-out"
            style={{ height: `${whitePct}%` }}
          />
        </>
      ) : (
        <>
          <div
            className="w-full bg-[#EAE2D3] transition-all duration-300 ease-out"
            style={{ height: `${whitePct}%` }}
          />
          <div
            className="w-full bg-[#24211D] transition-all duration-300 ease-out"
            style={{ height: `${100 - whitePct}%` }}
          />
        </>
      )}

      {/* Center equilibrium tick */}
      <div className="absolute top-1/2 left-0 right-0 h-px bg-[#C89B3C]/45 pointer-events-none" />

      {/* Score label positioned in the winning side's end */}
      <span
        className={`absolute left-0 right-0 text-center font-mono text-[10px] font-bold tabular-nums px-0.5 leading-none ${
          whiteAhead
            ? bottomWhite
              ? 'bottom-2 text-[#181613]'
              : 'top-2 text-[#181613]'
            : bottomWhite
              ? 'top-2 text-[#EAE2D3]'
              : 'bottom-2 text-[#EAE2D3]'
        }`}
      >
        {label}
      </span>
    </div>
  );
};
